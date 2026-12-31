import { describe, expect, it, vi } from 'vitest';

// The runner builds a RuntimeUiProjector, which imports the editor API. The
// projector's own behaviour has its own suite; here it only has to exist.
vi.mock('vscode', () => ({ l10n: { t: (message: string) => message } }));

import { runQueuedAgent } from '../../src/services/run-queued-agent';

import type {
  QueuedAgentInput,
  QueuedAgentParts,
  QueuedAgentView,
} from '../../src/services/run-queued-agent.types';

function lease(fileIds: string[]): {
  fileIds: string[];
  accept: ReturnType<typeof vi.fn>;
  rollback: ReturnType<typeof vi.fn>;
} {
  return { fileIds, accept: vi.fn(), rollback: vi.fn(async () => undefined) };
}

function parts(overrides: {
  attachmentLease?: ReturnType<typeof lease>;
  execute?: ReturnType<typeof vi.fn>;
}): {
  parts: QueuedAgentParts;
  acquireAttachments: ReturnType<typeof vi.fn>;
  legacyExecute: ReturnType<typeof vi.fn>;
  studioExecute: ReturnType<typeof vi.fn>;
} {
  const acquireAttachments = vi.fn(async () => overrides.attachmentLease ?? lease([]));
  const legacyExecute = vi.fn(async () => undefined);
  const studioExecute = overrides.execute ?? vi.fn(async () => undefined);
  return {
    acquireAttachments,
    legacyExecute,
    studioExecute,
    parts: {
      workflows: {
        acquireAttachments,
        execute: legacyExecute,
        runtimeThread: vi.fn(async () => 'thread-1'),
      },
      studio: { execute: studioExecute },
      state: {
        snapshot: { runtime: { protocolSelection: { mode: 'runtime-v2', descriptor: {} } } },
      },
    } as unknown as QueuedAgentParts,
  };
}

const view: QueuedAgentView = {
  view: () => null,
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } as never,
};

function input(attachments: unknown[]): QueuedAgentInput {
  return {
    queuedInput: {
      content: 'Summarise the attached runbook.',
      attachments,
      selection: { routingMode: 'AUTO' },
    },
    requestId: 'request-1',
    signal: new AbortController().signal,
  } as unknown as QueuedAgentInput;
}

/**
 * Attaching a file used to cost the user the agent.
 *
 * Runtime V2 had no carrier for attachments, so any request with one was sent
 * down the legacy path instead — quietly, and with the tools left behind. The
 * run start now carries `fileIds`, so the file and the agent arrive together.
 */
describe('a queued agent run carries its attachments', () => {
  it('stays on Runtime V2 when a file is attached', async () => {
    const harness = parts({ attachmentLease: lease(['file-1']) });

    await runQueuedAgent(harness.parts, view, input([{ name: 'runbook.md' }]));

    expect(harness.studioExecute).toHaveBeenCalledTimes(1);
    expect(harness.legacyExecute).not.toHaveBeenCalled();
  });

  it('passes the uploaded file ids to the run', async () => {
    const harness = parts({ attachmentLease: lease(['file-1', 'file-2']) });

    await runQueuedAgent(harness.parts, view, input([{ name: 'a.md' }, { name: 'b.md' }]));

    expect(harness.studioExecute.mock.calls[0]?.[0]).toMatchObject({
      fileIds: ['file-1', 'file-2'],
    });
  });

  it('uploads nothing, and sends no fileIds, when there is no attachment', async () => {
    // An empty array would make every ordinary run look like one that had
    // attachments and lost them.
    const harness = parts({});

    await runQueuedAgent(harness.parts, view, input([]));

    expect(harness.acquireAttachments).not.toHaveBeenCalled();
    expect('fileIds' in (harness.studioExecute.mock.calls[0]?.[0] ?? {})).toBe(false);
  });

  it('asks the server to read a large attachment, never in bypass mode', async () => {
    const carried = async (permissionMode: string): Promise<unknown> => {
      const harness = parts({ attachmentLease: lease(['file-1']) });
      Object.assign(harness.parts.state.snapshot, {
        permissionMode,
        runtime: {
          protocolSelection: {
            mode: 'runtime-v2',
            descriptor: { startFields: { outsideReading: true } },
          },
        },
      });
      await runQueuedAgent(harness.parts, view, input([{ name: 'a.md' }]));
      return harness.studioExecute.mock.calls[0]?.[0];
    };

    expect(await carried('AUTONOMOUS_SCOPED')).toMatchObject({
      carriers: { outsideReading: true },
    });
    expect(await carried('BYPASS_PERMISSIONS')).not.toHaveProperty('carriers');
  });

  it('accepts the lease only once the run has settled', async () => {
    const attachmentLease = lease(['file-1']);
    const harness = parts({ attachmentLease });

    await runQueuedAgent(harness.parts, view, input([{ name: 'runbook.md' }]));

    expect(attachmentLease.accept).toHaveBeenCalledTimes(1);
    expect(attachmentLease.rollback).not.toHaveBeenCalled();
  });

  it('rolls the upload back when the run throws, leaving no orphan', async () => {
    const attachmentLease = lease(['file-1']);
    const harness = parts({
      attachmentLease,
      execute: vi.fn(async () => {
        throw new Error('provider refused');
      }),
    });

    await expect(
      runQueuedAgent(harness.parts, view, input([{ name: 'runbook.md' }])),
    ).rejects.toThrow('provider refused');
    expect(attachmentLease.rollback).toHaveBeenCalledTimes(1);
    expect(attachmentLease.accept).not.toHaveBeenCalled();
  });
});

describe('a queued agent run tells the hooks', () => {
  it('announces an interrupt when the run throws, and keeps the original error', async () => {
    const emit = vi.fn(async () => ({ blocked: false, reason: 'passed' }));
    const harness = parts({
      execute: vi.fn(async () => {
        throw new Error('provider refused');
      }),
    });
    Object.assign(harness.parts.studio, { hooks: { emit } });

    await expect(runQueuedAgent(harness.parts, view, input([]))).rejects.toThrow(
      'provider refused',
    );

    expect(emit).toHaveBeenCalledWith({ event: 'interrupt', reason: 'error' });
  });
});

describe('a queued agent run with research', () => {
  async function run(researchMode: string, web: boolean) {
    const harness = parts({});
    Object.assign(harness.parts.state.snapshot.runtime, {
      capabilityManifest: {
        targets: [{ capabilities: web ? ['workspace.web'] : [] }],
      },
    });
    const queued = input([]);
    Object.assign(queued.queuedInput, { researchMode });
    await runQueuedAgent(harness.parts, view, queued);
    const sent = harness.studioExecute.mock.calls[0]?.[0] as
      { prompt: string; webMode?: string; carriers?: object } | undefined;
    return { ...harness, sent };
  }

  it.each(['AUTO', 'NONE'])('keeps the agent and adds nothing to the prompt: %s', async (mode) => {
    const { sent, legacyExecute } = await run(mode, true);

    expect(sent?.webMode).toBe(mode);
    expect(sent?.prompt).toBe('Summarise the attached runbook.');
    expect(legacyExecute).not.toHaveBeenCalled();
  });

  it('keeps the agent for a chosen search and tells it to use the web tool', async () => {
    const { sent, legacyExecute } = await run('SEARCH', true);

    expect(sent?.prompt).toContain('use workspace.web');
    expect(sent?.carriers).toBeUndefined();
    expect(legacyExecute).not.toHaveBeenCalled();
  });

  it('keeps the older path for a chosen search when there is no web tool', async () => {
    const { legacyExecute, studioExecute } = await run('SEARCH', false);

    expect(legacyExecute).toHaveBeenCalledOnce();
    expect(studioExecute).not.toHaveBeenCalled();
  });
});

describe('a composer agent run with the selection or the file', () => {
  const collected = {
    files: [{ content: 'return value * 2;', path: 'src/bug.ts' }],
    receipt: { excluded: [], included: ['src/bug.ts'], totalBytes: 17, truncated: false },
  };
  const run = async (startFields: object) => {
    const harness = parts({});
    Object.assign(harness.parts.state.snapshot.runtime.protocolSelection, {
      descriptor: { startFields },
    });
    const queued = input([]);
    Object.assign(queued.queuedInput, { collected });
    await runQueuedAgent(harness.parts, view, queued);
    return harness.studioExecute.mock.calls[0]?.[0] as {
      prompt: string;
      carriers?: { workspaceContext?: string };
    };
  };

  it('hands it to a server that takes the context beside the prompt', async () => {
    const sent = await run({ workspaceContext: true });

    expect(sent.carriers?.workspaceContext).toContain('return value * 2;');
    expect(sent.prompt).toBe('Summarise the attached runbook.');
  });

  it('puts it inside the prompt for a server that does not', async () => {
    const sent = await run({});

    expect(sent.prompt).toContain('return value * 2;');
    expect(sent.prompt).toContain('Summarise the attached runbook.');
  });
});

describe('a composer agent run on a router mode', () => {
  const run = async (routingMode: string, startFields: object, provider?: string) => {
    const harness = parts({});
    Object.assign(harness.parts.state.snapshot.runtime.protocolSelection, {
      descriptor: { startFields },
    });
    const queued = input([]);
    Object.assign(queued.queuedInput, {
      selection: {
        routingMode,
        ...(provider === undefined ? {} : { provider, model: 'picked' }),
      },
    });
    await runQueuedAgent(harness.parts, view, queued);
    return harness;
  };

  it.each(['LOCAL_ONLY', 'PRIVACY_FIRST'])('sends %s with the run start', async (mode) => {
    const harness = await run(mode, { routingMode: true });

    expect(harness.studioExecute.mock.calls[0]?.[0]).toMatchObject({
      carriers: { routingMode: mode },
    });
  });

  it('keeps the older path on a server that cannot take the mode', async () => {
    const harness = await run('LOCAL_ONLY', {});

    expect(harness.legacyExecute).toHaveBeenCalledOnce();
    expect(harness.studioExecute).not.toHaveBeenCalled();
  });

  it.each([
    ['automatic routing', 'AUTO', undefined],
    ['a picked model', 'MANUAL_MODEL', 'OLLAMA'],
  ])('names no mode for %s', async (_name, mode, provider) => {
    const harness = await run(mode, {}, provider);

    expect(harness.studioExecute.mock.calls[0]?.[0]).not.toHaveProperty('carriers');
  });
});

describe('a queued agent run keeps the typed words', () => {
  async function started(startFields: object) {
    const harness = parts({});
    Object.assign(harness.parts.state.snapshot.runtime.protocolSelection, {
      descriptor: { startFields },
    });
    await runQueuedAgent(harness.parts, view, input([]));
    return harness.studioExecute.mock.calls[0]?.[0] as { carriers?: { clientIntent?: string } };
  }

  it('sends them as clientIntent, which a reopened chat shows', async () => {
    const run = await started({ clientIntent: true });

    expect(run.carriers?.clientIntent).toBe('Summarise the attached runbook.');
  });

  it('sends the typed command, not the skill it expanded into, cut to 20,000 characters', async () => {
    const harness = parts({});
    Object.assign(harness.parts.state.snapshot.runtime.protocolSelection, {
      descriptor: { startFields: { clientIntent: true } },
    });
    const queued = input([]);
    Object.assign(queued.queuedInput, { content: 'The whole /verify skill text.' });

    await runQueuedAgent(harness.parts, view, {
      ...queued,
      typed: `/verify ${'x'.repeat(30_000)}`,
    });

    const sent = harness.studioExecute.mock.calls[0]?.[0] as {
      prompt: string;
      carriers?: { clientIntent?: string };
    };
    expect(sent.carriers?.clientIntent?.startsWith('/verify ')).toBe(true);
    expect(sent.carriers?.clientIntent).toHaveLength(20_000);
    expect(sent.prompt).toBe('The whole /verify skill text.');
  });

  it('sends nothing a server has not said it accepts', async () => {
    const run = await started({});

    expect(run.carriers).toBeUndefined();
  });
});
