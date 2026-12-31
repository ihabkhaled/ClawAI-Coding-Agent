import { createHash } from 'node:crypto';

import { describe, expect, it, vi } from 'vitest';

import { APPROVAL_RECEIPT_WRITE_FAILED_MESSAGE } from '../../src/core/run-approval-receipt.constants';
import { webText } from '../../src/core/web-text';
import { useProjectMemorySource } from '../../src/services/project-memory-context';
import { RunJournalService } from '../../src/services/run-journal-service';
import { RuntimePolicyV2Adapter } from '../../src/services/runtime-policy-v2-adapter';
import {
  executeRuntimeStudio,
  recoverRuntimeStudio,
} from '../../src/services/runtime-studio-execution';
import { vscodeRuntimeExecutionDependencies } from '../../src/services/vscode-runtime-execution';

import type { DurableRunJournal } from '../../src/core/durable-run-journal';
import type { RuntimeEvent } from '../../src/core/runtime/runtime-protocol.schemas';
import type {
  ToolDefinition,
  ToolInvocation,
  ToolResult,
} from '../../src/core/runtime/runtime-tool-contracts';
import type { RuntimeRunService } from '../../src/services/runtime-run-service';
import type { RuntimeStudioInput } from '../../src/services/runtime-studio.types';

vi.mock('vscode', () => ({ l10n: { t: (message: string) => message } }));

const RUN_ID = 'runtime:captured';
const ARGUMENT_TEXT = 'ARGUMENT-TEXT-THAT-MUST-NOT-BE-STORED';
const epochs = { account: 1, workspace: 1, target: 1, policy: 1 };

const definition: ToolDefinition = {
  schemaVersion: '2.0',
  name: 'workspace.git',
  version: '2.0.0',
  description: 'Commit staged changes.',
  operations: ['commit'],
  riskClasses: ['git-mutate'],
  targetIds: ['target:workspace'],
  inputSchema: {
    type: 'object',
    additionalProperties: false,
    properties: { message: { type: 'string', maxLength: 200 } },
  },
};

function digest(value: unknown): string {
  return `sha256:${createHash('sha256').update(JSON.stringify(value)).digest('hex')}`;
}

interface Observer {
  readonly onEvent: (event: RuntimeEvent) => Promise<void>;
}
type Follow = (runtime: RuntimeRunService, observer: Observer) => Promise<void>;

/** The extension host as the studio sees it, around a real policy adapter and journal service. */
function studio(approve: () => Promise<boolean>, failReceiptWrites = false, folder?: string) {
  const disk = new Map<string, string>();
  let key: Uint8Array | undefined;
  let broken = false;
  const journals = new RunJournalService(
    {
      read: async (id) => disk.get(id),
      write: async (id, value) => {
        if (broken) throw new Error('disk full');
        disk.set(id, value);
      },
      delete: async (id) => {
        disk.delete(id);
      },
      list: async () => [...disk.keys()],
    },
    {
      get: async () => key,
      set: async (value) => {
        key = value;
      },
    },
    () => false,
  );
  const policy = new RuntimePolicyV2Adapter(
    {
      accountId: () => 'account:test',
      backendOrigin: () => 'https://claw.local',
      workspaceId: () => 'workspace:test',
      workspaceRoot: () => 'D:/workspace',
      mode: () => 'MANUAL',
      workspaceTrusted: () => true,
      userPresent: () => true,
      organizationPolicy: () => undefined,
      approve: async () => {
        const answer = await approve();
        // Breaks the disk only from the answer on, so the run itself can start.
        broken = failReceiptWrites;
        return answer;
      },
    },
    {
      load: async () => ({ deniedEffects: [], maximumRisk: 'R4', requireApproval: [], rules: [] }),
    },
  );
  const warn = vi.fn();
  const storedWhenTheEffectRan: (readonly unknown[])[] = [];
  const execute = vi.fn(async () => {
    if (!broken) {
      storedWhenTheEffectRan.push((await journals.load(RUN_ID))?.approvalReceipts ?? []);
    }
    return { structured: { committed: true } };
  });
  const releases: (() => void)[] = [];
  let follow: Follow = async () => undefined;
  const host = {
    epochs,
    router: { definitions: () => [definition] },
    externalOutputs: { snapshot: () => [] },
    policy,
    hooks: { run: async () => undefined },
    transport: {
      cancel: async () => undefined,
      start: async () => ({ runId: RUN_ID }),
      submitResult: async () => undefined,
    },
    stream: {
      follow: (_runId: string, runtime: RuntimeRunService, observer: Observer) =>
        follow(runtime, observer),
    },
    observability: { emit: () => undefined, emitUsage: () => undefined },
    journals,
    flagship: { steerIfActive: () => undefined },
    state: { applyRuntimeEvent: () => undefined, resumeRuntimeRun: () => undefined },
    configuration: {
      read: () => ({
        effortMode: 'ULTRA',
        agentMode: 'AUTO',
        permissionMode: 'ASK',
        loadKnowledge: false,
      }),
    },
    workspaceScope: {
      selectedFolderPath: () => folder,
      snapshot: () => ({ folders: [{ path: folder }] }),
    },
    logger: { warn },
    routeTargets: () => ({ execute }),
    fingerprint: async () => ({
      account: 'account',
      workspace: 'workspace',
      target: 'target',
      policy: 'policy',
      files: digest('files'),
      gitHead: 'abc123',
    }),
    setActiveRuntime: vi.fn<(runtime: unknown, runId: unknown, input: unknown) => void>(),
    cancelApprovals: () => {
      for (const release of releases.splice(0)) release();
    },
    hash: digest,
  };
  const dependencies = (route: Partial<RuntimeStudioInput> = {}) =>
    vscodeRuntimeExecutionDependencies(
      host as never,
      {
        prompt: 'commit the change',
        threadId: 'thread:receipt-studio',
        requestId: '5b1d0f0e-6b0a-4a1e-9c1a-2f3d4e5a6b7c',
        signal: new AbortController().signal,
        onEvent: () => undefined,
        ...route,
      },
      { targets: [{ capabilities: ['workspace.git'] }] } as never,
    );
  return {
    policy,
    journals,
    warn,
    execute,
    releases,
    storedWhenTheEffectRan,
    dependencies,
    transport: host.transport,
    registered: () => host.setActiveRuntime.mock.calls.at(0)?.[2] as RuntimeStudioInput,
    onFollow: (next: Follow) => {
      follow = next;
    },
  };
}

function commitCall(turnId: string, suffix = 'one'): ToolInvocation {
  return {
    schemaVersion: '2.0',
    invocationId: `invocation:commit-${suffix}`,
    runId: RUN_ID,
    turnId,
    toolName: 'workspace.git',
    toolVersion: '2.0.0',
    operation: 'commit',
    arguments: { message: ARGUMENT_TEXT },
    targetId: 'target:workspace',
    epochs,
    idempotencyKey: `idempotency:commit-${suffix}`,
    requestedAt: new Date().toISOString(),
  };
}

function dispatchCommit(runtime: RuntimeRunService, suffix = 'one'): Promise<ToolResult> {
  const turnId = `turn:receipt-${suffix}`;
  runtime.beginModelTurn(false, turnId);
  return runtime.dispatch(commitCall(turnId, suffix), {
    action: 'continue',
    nextTurnId: `turn:receipt-after-${suffix}`,
  });
}

describe('approval receipts through the studio', () => {
  it.each([
    [true, 'approved', 'succeeded', 1],
    [false, 'denied', 'denied', 0],
  ] as const)('answer %s is journaled as %s', async (answer, decision, status, effects) => {
    const host = studio(async () => answer);
    let result: ToolResult | undefined;
    host.onFollow(async (runtime) => {
      result = await dispatchCommit(runtime);
    });

    await executeRuntimeStudio(host.dependencies());

    const journal = await host.journals.load(RUN_ID);
    expect(result?.status).toBe(status);
    expect(host.execute).toHaveBeenCalledTimes(effects);
    expect(journal?.approvalReceipts).toEqual([
      expect.objectContaining({
        invocationId: 'invocation:commit-one',
        toolName: 'workspace.git',
        operation: 'commit',
        decision,
        decidedBy: 'user',
      }),
    ]);
    expect(JSON.stringify(journal)).not.toContain(ARGUMENT_TEXT);
    // An approval is on disk before its effect runs.
    expect(host.storedWhenTheEffectRan.map((stored) => stored.length)).toEqual(
      Array.from({ length: effects }, () => 1),
    );
    expect(host.warn).not.toHaveBeenCalled();
  });

  it.each([
    [true, 'approved', 'succeeded', 1],
    [false, 'denied', 'denied', 0],
  ] as const)(
    'a failed write leaves answer %s alone and logs ids only',
    async (answer, decision, status, effects) => {
      const host = studio(async () => answer, true);
      let result: ToolResult | undefined;
      host.onFollow(async (runtime) => {
        result = await dispatchCommit(runtime);
      });

      await executeRuntimeStudio(host.dependencies());

      expect(result?.status).toBe(status);
      expect(host.execute).toHaveBeenCalledTimes(effects);
      expect(host.warn.mock.calls).toEqual([
        [
          APPROVAL_RECEIPT_WRITE_FAILED_MESSAGE,
          { invocationRunId: RUN_ID, invocationId: 'invocation:commit-one', decision },
        ],
      ]);
    },
  );

  it('records no user denial for a card the ending run withdraws', async () => {
    let asked: () => void = () => undefined;
    const cardShown = new Promise<void>((resolve) => {
      asked = resolve;
    });
    const releases: (() => void)[] = [];
    const host = studio(() => {
      asked();
      return new Promise<boolean>((resolve) => {
        releases.push(() => {
          resolve(false);
        });
      });
    });
    let pending: Promise<unknown> = Promise.resolve();
    host.onFollow(async (runtime, observer) => {
      pending = dispatchCommit(runtime).catch(() => undefined);
      await cardShown;
      host.releases.push(...releases);
      // The backend ends the run itself, so nothing aborts the waiting card first.
      await observer.onEvent({
        schemaVersion: '2.0',
        eventId: 'event:receipt-ended',
        runId: RUN_ID,
        sequence: 0,
        timestamp: new Date().toISOString(),
        type: 'run.completed',
        visibility: 'user',
        sensitivity: 'sensitive-redacted',
        epochs,
        payload: {},
      });
    });

    await executeRuntimeStudio(host.dependencies());
    await pending;

    expect(host.releases).toEqual([]);
    expect(await host.journals.load(RUN_ID)).not.toHaveProperty('approvalReceipts');
    expect(host.execute).not.toHaveBeenCalled();
  });

  it('stops writing when the run is over', async () => {
    const host = studio(async () => true);

    await executeRuntimeStudio(host.dependencies());
    await host.policy.evaluate(commitCall('turn:receipt-late', 'late'));

    expect(await host.journals.load(RUN_ID)).not.toHaveProperty('approvalReceipts');
    expect(host.warn).not.toHaveBeenCalled();
  });

  it('records into a recovered run whose journal had no receipts', async () => {
    const host = studio(async () => true);
    await executeRuntimeStudio(host.dependencies());
    const stored = await host.journals.load(RUN_ID);
    if (stored === undefined) throw new Error('missing journal');
    const resumable: DurableRunJournal = { ...stored, lifecycle: 'resumable' };
    let result: ToolResult | undefined;
    host.onFollow(async (runtime) => {
      result = await dispatchCommit(runtime, 'recovered');
    });

    await recoverRuntimeStudio(host.dependencies(), resumable, { epochs } as never);
    await host.policy.evaluate(commitCall('turn:receipt-late', 'late'));

    expect(result?.status).toBe('succeeded');
    expect(host.execute).toHaveBeenCalledTimes(1);
    expect((await host.journals.load(RUN_ID))?.approvalReceipts).toEqual([
      expect.objectContaining({
        invocationId: 'invocation:commit-recovered',
        decision: 'approved',
      }),
    ]);
  });
});

describe('a run that may write, after an answer built from outside text', () => {
  const thread = 'thread:receipt-studio';
  const start = async (answered: boolean, readOnly: boolean) => {
    webText.use(undefined);
    const host = studio(async () => true);
    const asked = vi.fn(async (_threadId: string) => answered);
    const dependencies = host.dependencies();
    await executeRuntimeStudio({
      ...dependencies,
      input: { ...dependencies.input, ...(readOnly ? { readOnly: true } : {}) },
      earlierOutsideText: asked,
    });
    return asked;
  };

  it.each([true, false])('marks the conversation before it starts (%s)', async (answered) => {
    const asked = await start(answered, false);

    expect(asked).toHaveBeenCalledWith(thread, expect.any(AbortSignal));
    expect(webText.holds(thread)).toBe(answered);
  });

  it('asks for this run only when the history cannot be read', async () => {
    webText.use(undefined);
    const host = studio(async () => true);
    const dependencies = host.dependencies();
    const during: boolean[] = [];
    await executeRuntimeStudio({
      ...dependencies,
      hash: (value) => {
        during.push(webText.holds(thread));
        return dependencies.hash(value);
      },
      earlierOutsideText: async () => 'unknown',
    });

    expect(during).toContain(true);
    expect(webText.holds(thread)).toBe(false);
  });

  it('lets go of that hold when the run cannot even be set up', async () => {
    webText.use(undefined);
    const host = studio(async () => true);
    const dependencies = host.dependencies();

    await expect(
      executeRuntimeStudio({
        ...dependencies,
        targetRouter: () => {
          throw new Error('no router');
        },
        earlierOutsideText: async () => 'unknown',
      }),
    ).rejects.toThrow('no router');

    expect(webText.holds(thread)).toBe(false);
  });

  it('is not looked up for a run that cannot write', async () => {
    expect(await start(true, true)).not.toHaveBeenCalled();
  });
});

describe('the route of a resumed run', () => {
  type Route = Partial<RuntimeStudioInput>;

  /** Runs once, then resumes it in a window that knows nothing of how it was routed. */
  async function resume(
    route: Route,
    stored?: (journal: DurableRunJournal) => DurableRunJournal,
    folder?: string,
  ) {
    const first = studio(async () => true);
    await executeRuntimeStudio(first.dependencies(route));
    const journal = await first.journals.load(RUN_ID);
    if (journal?.recovery === undefined) throw new Error('missing journal');
    const later = studio(async () => true, false, folder);
    const start = vi.spyOn(later.transport, 'start');
    const resumable: DurableRunJournal = { ...journal, lifecycle: 'resumable' };
    await recoverRuntimeStudio(later.dependencies(), stored?.(resumable) ?? resumable, {
      epochs,
    } as never);
    return { journal, start, input: later.registered() };
  }

  it.each(['LOCAL_ONLY', 'PRIVACY_FIRST'] as const)('keeps %s', async (routingMode) => {
    const { journal, input, start } = await resume({ carriers: { routingMode } });

    expect(journal.recovery?.start.routingMode).toBe(routingMode);
    expect(input.carriers).toEqual({ routingMode });
    expect(input.threadId).toBe(journal.threadId);
    // The server still holds the run and its mode: nothing is started again.
    expect(start).not.toHaveBeenCalled();
  });

  it('keeps local models only on the registered request while project memory copies it', async () => {
    const source = useProjectMemorySource({
      notes: () => '',
      watch: (input) => ({ input: { ...input }, preamble: () => '' }),
    });
    try {
      const { journal, input } = await resume(
        { carriers: { routingMode: 'LOCAL_ONLY' } },
        undefined,
        'no-such-folder',
      );

      expect(input.carriers).toEqual({ routingMode: 'LOCAL_ONLY' });
      expect(input.threadId).toBe(journal.threadId);
    } finally {
      source.dispose();
    }
  });

  it('keeps the picked model', async () => {
    const { input } = await resume({ provider: 'OLLAMA', model: 'small' });

    expect(input).toMatchObject({ provider: 'OLLAMA', model: 'small' });
    expect(input).not.toHaveProperty('routeUnknown');
  });

  it('knows an automatic run as automatic', async () => {
    const { journal, input } = await resume({});

    expect(journal.recovery?.start.routingMode).toBe('AUTO');
    expect(input).not.toHaveProperty('routeUnknown');
    expect(input).not.toHaveProperty('carriers');
  });

  it('says the route is unknown for a journal that predates it', async () => {
    const { input } = await resume({}, (journal) => {
      const capsule = journal.recovery;
      if (capsule === undefined) throw new Error('missing capsule');
      const start = { ...capsule.start };
      delete start.routingMode;
      return { ...journal, recovery: { ...capsule, start } };
    });

    expect(input).toMatchObject({ routeUnknown: true });
  });
});

describe('a run that asked the server to read text from outside', () => {
  const thread = 'thread:receipt-studio';

  it.each([true, false])('marks the conversation only then (%s)', async (reads) => {
    webText.use(undefined);
    const dependencies = studio(async () => true).dependencies();

    await executeRuntimeStudio({
      ...dependencies,
      input: {
        ...dependencies.input,
        ...(reads ? { carriers: { outsideReading: true as const } } : {}),
      },
    });

    expect(webText.holds(thread)).toBe(reads);
  });
});
