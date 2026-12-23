import { describe, expect, it, vi } from 'vitest';

import { recoverVscodeRuntime } from '../../src/services/vscode-runtime-recovery';
import { ORPHAN_RUN_CANCEL_WAIT_MS } from '../../src/services/vscode-runtime-recovery.constants';

import type { DurableRunJournal } from '../../src/core/durable-run-journal';

const hash = `sha256:${'a'.repeat(64)}`;
const epochs = { account: 1, workspace: 2, target: 3, policy: 4 };
const fingerprints = {
  account: 'account:one',
  workspace: 'workspace:one',
  target: 'target:one',
  policy: 'policy:one',
  files: hash,
  gitHead: 'abc123',
};

function journal(runId: string, updatedAt: string, recovery = true): DurableRunJournal {
  return {
    schemaVersion: 1,
    runId,
    threadId: `thread:${runId}`,
    lifecycle: 'resumable',
    goal: 'Resume safely.',
    policySnapshotHash: hash,
    capabilitySnapshotHash: hash,
    fingerprints,
    invocations: [],
    fileTransactionIds: [],
    processHandles: [],
    serviceHandles: [],
    budget: {},
    evidenceReferences: [],
    labels: [],
    pinned: false,
    lastEventSequence: 4,
    createdAt: '2026-08-26T00:00:00.000Z',
    updatedAt,
    ...(recovery
      ? {
          recovery: {
            version: 1 as const,
            start: {
              turnId: `turn:${runId}`,
              clientRequestId: `request:${runId}`,
              idempotencyKey: `request:${runId}`,
              manifestHash: hash,
              toolCatalogHash: hash,
              provider: 'AUTO',
              model: 'AUTO',
              epochs,
              definitions: [],
            },
            budgetState: {
              budget: {
                maxModelTurns: 10,
                maxToolCalls: 20,
                maxToolRounds: 20,
                maxRepairAttempts: 1,
                maxRuntimeMs: 60_000,
                maxOutputBytes: 1_048_576,
                maxToolResultBytes: 262_144,
              },
              startedAtMs: 1,
              usage: {
                modelTurns: 0,
                toolCalls: 0,
                toolRounds: 0,
                repairAttempts: 0,
                outputBytes: 0,
                toolResultBytes: 0,
              },
            },
          },
        }
      : {}),
  };
}

describe('VS Code runtime startup recovery', () => {
  it('blocks an unsafe newest journal and adopts the next eligible run once', async () => {
    const unsafe = journal('runtime:unsafe-0001', '2026-08-26T00:00:03.000Z', false);
    const eligible = journal('runtime:eligible-0001', '2026-08-26T00:00:02.000Z');
    const terminal = {
      ...journal('runtime:done-0001', '2026-08-26T00:00:04.000Z'),
      lifecycle: 'completed' as const,
    };
    const bindings = [eligible, unsafe].map((candidate) => ({
      threadId: candidate.threadId,
      runId: candidate.runId,
      generation: `generation:${candidate.runId}`,
      epochs,
    }));
    const save = vi.fn(async () => undefined);
    const transport = {
      cancel: vi.fn(async (_runId: string) => undefined),
      release: vi.fn(async (_runId: string) => undefined),
    };
    const recover = vi.fn(
      async (_dependencies: unknown, _journal: DurableRunJournal, _binding: unknown) => undefined,
    );
    const result = await recoverVscodeRuntime(
      {
        bindings: { list: async () => bindings } as never,
        journals: { list: async () => [eligible, terminal, unsafe], save } as never,
        logger: { warn: vi.fn() },
        fingerprint: async () => fingerprints,
        setEpochs: vi.fn(),
        execution: () => ({ transport }) as never,
        recover,
      },
      {
        prompt: 'recover',
        threadId: 'thread:recovery',
        requestId: 'request:recovery',
        signal: new AbortController().signal,
        onEvent: vi.fn(),
        onApproval: vi.fn(),
      },
      {} as never,
    );

    expect(result).toBe(true);
    expect(save).toHaveBeenCalledOnce();
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({ runId: unsafe.runId, lifecycle: 'blocked-by-drift' }),
    );
    expect(recover).toHaveBeenCalledOnce();
    expect(recover.mock.calls[0]?.[1]).toMatchObject({ runId: eligible.runId });
    expect(transport.cancel.mock.calls).toEqual([[unsafe.runId]]);
    expect(transport.release.mock.calls).toEqual([[unsafe.runId]]);
  });
});

type Invocation = DurableRunJournal['invocations'][number];

function call(
  effectState: Invocation['effectState'],
  repeatability: Invocation['repeatability'],
): Invocation {
  return {
    invocationId: `invocation:${effectState}`,
    idempotencyKey: `idempotency:${effectState}`,
    repeatability,
    effectState,
  };
}

function restarted(
  journals: readonly DurableRunJournal[],
  options: { readonly account?: string; readonly unbound?: boolean } = {},
) {
  const events: string[] = [];
  const saved: DurableRunJournal[] = [];
  const transport = {
    cancel: vi.fn(async (_runId: string): Promise<void> => {
      events.push('cancel');
    }),
    release: vi.fn(async (_runId: string): Promise<void> => {
      events.push('release');
    }),
    submitResult: vi.fn(),
  };
  const notice = vi.fn(() => {
    events.push('notice');
  });
  const warn = vi.fn();
  const recover = vi.fn(async () => undefined);
  const bindings = journals.map(({ runId, threadId }) => ({
    runId,
    threadId,
    generation: `generation:${runId}`,
    epochs,
  }));
  const run = (): Promise<boolean> =>
    recoverVscodeRuntime(
      {
        bindings: { list: async () => (options.unbound === true ? [] : bindings) } as never,
        journals: {
          list: async () => journals,
          save: async (candidate: DurableRunJournal) => {
            events.push('save');
            saved.push(candidate);
          },
        } as never,
        logger: { warn },
        fingerprint: async () => ({
          ...fingerprints,
          account: options.account ?? fingerprints.account,
        }),
        setEpochs: vi.fn(),
        execution: () => ({ transport }) as never,
        recover,
      },
      {
        prompt: 'recover',
        threadId: 'thread:recovery',
        requestId: 'request:recovery',
        signal: new AbortController().signal,
        onEvent: vi.fn(),
        onToolCallInterrupted: notice,
      },
      {} as never,
    );
  return { events, notice, recover, run, saved, transport, warn };
}

function cutShort(runId: string, invocation: Invocation): DurableRunJournal {
  return { ...journal(runId, '2026-08-26T00:00:03.000Z'), invocations: [invocation] };
}

describe('a restart in the middle of a tool call', () => {
  it.each([
    ['a write that was executing', call('executing', 'non-repeatable')],
    ['a read that was executing', call('executing', 'idempotent')],
    ['a read that was only requested', call('prepared', 'idempotent')],
    ['a write that was only requested', call('prepared', 'non-repeatable')],
  ])('ends the run and tells the user after %s, and repeats nothing', async (_name, invocation) => {
    const cut = cutShort('runtime:cut-0001', invocation);
    const h = restarted([cut]);

    await expect(h.run()).resolves.toBe(false);

    expect(h.events).toEqual(['notice', 'cancel', 'release', 'save']);
    expect(h.transport.cancel).toHaveBeenCalledWith(cut.runId);
    expect(h.saved).toEqual([{ ...cut, lifecycle: 'abandoned' }]);
    expect(h.recover).not.toHaveBeenCalled();
    expect(h.transport.submitResult).not.toHaveBeenCalled();
  });

  it('still releases, reports and finishes when the server refuses the cancel', async () => {
    const h = restarted([cutShort('runtime:cut-0001', call('executing', 'non-repeatable'))]);
    h.transport.cancel.mockRejectedValueOnce(new Error('offline'));
    h.transport.release.mockRejectedValueOnce(new Error('storage is full'));

    await expect(h.run()).resolves.toBe(false);

    expect(h.notice).toHaveBeenCalledOnce();
    expect(h.transport.release).toHaveBeenCalledOnce();
    expect(h.saved[0]?.lifecycle).toBe('abandoned');
    expect(h.warn).toHaveBeenCalledTimes(3);
  });

  it('does not wait for a cancel the server never answers', async () => {
    vi.useFakeTimers();
    try {
      const h = restarted([cutShort('runtime:cut-0001', call('executing', 'non-repeatable'))]);
      h.transport.cancel.mockReturnValueOnce(new Promise<void>(() => undefined));
      const running = h.run();
      await vi.advanceTimersByTimeAsync(ORPHAN_RUN_CANCEL_WAIT_MS);
      await expect(running).resolves.toBe(false);
      expect(h.transport.release).toHaveBeenCalledOnce();
      expect(h.saved[0]?.lifecycle).toBe('abandoned');
    } finally {
      vi.useRealTimers();
    }
  });

  it('never cancels with another account, but releases the run and warns', async () => {
    const h = restarted([cutShort('runtime:cut-0001', call('executing', 'non-repeatable'))], {
      account: 'account:two',
    });
    await h.run();
    expect(h.transport.cancel).not.toHaveBeenCalled();
    expect(h.events).toEqual(['notice', 'release', 'save']);
  });

  it('leaves a run without a binding alone: another window may be running it', async () => {
    const h = restarted([cutShort('runtime:cut-0001', call('executing', 'non-repeatable'))], {
      unbound: true,
    });
    await h.run();
    expect(h.notice).not.toHaveBeenCalled();
    expect(h.transport.cancel).not.toHaveBeenCalled();
    expect(h.transport.release).not.toHaveBeenCalled();
    expect(h.saved[0]?.lifecycle).toBe('blocked-by-drift');
  });

  it('warns once for several cut runs and still resumes a healthy one', async () => {
    const healthy = journal('runtime:healthy-0001', '2026-08-26T00:00:01.000Z');
    const h = restarted([
      cutShort('runtime:cut-0001', call('executing', 'non-repeatable')),
      cutShort('runtime:cut-0002', call('prepared', 'idempotent')),
      { ...healthy, invocations: [call('committed', 'non-repeatable')] },
    ]);
    await expect(h.run()).resolves.toBe(true);
    expect(h.notice).toHaveBeenCalledOnce();
    expect(h.transport.cancel).toHaveBeenCalledTimes(2);
    expect(h.recover).toHaveBeenCalledOnce();
  });

  it('is silent about a run that already failed in front of the user', async () => {
    const failed = {
      ...cutShort('runtime:cut-0001', call('executing', 'non-repeatable')),
      lifecycle: 'needs-revalidation' as const,
    };
    const h = restarted([failed]);
    await h.run();
    expect(h.notice).not.toHaveBeenCalled();
    expect(h.saved[0]?.lifecycle).toBe('blocked-by-drift');
  });
});

describe('a drifted run with no interrupted call', () => {
  it('keeps its binding under another account, so signing back in can resume it', async () => {
    const h = restarted([journal('runtime:drift-0001', '2026-08-26T00:00:03.000Z')], {
      account: 'account:two',
    });
    await h.run();
    expect(h.events).toEqual(['save']);
    expect(h.saved[0]?.lifecycle).toBe('blocked-by-drift');
  });
});
