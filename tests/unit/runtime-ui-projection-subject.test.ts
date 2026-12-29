import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => ({
  l10n: {
    t: (message: string, ...values: (number | string)[]) =>
      values.reduce<string>(
        (result, value, index) => result.replace(`{${String(index)}}`, String(value)),
        message,
      ),
  },
}));

import { RuntimeUiProjector } from '../../src/services/runtime-ui-projection';

import type { RuntimeEvent } from '../../src/core/runtime/runtime-protocol.schemas';
import type { OutputLogger } from '../../src/infrastructure/output-logger';
import type { ChatViewProvider } from '../../src/webview/chat-view-provider';

const REQUEST_ID = '1c2f7f0e-6a2b-4d1e-9f0a-2b8c4d6e8f01';

const journal: RuntimeEvent[] = JSON.parse(
  readFileSync(
    fileURLToPath(
      new URL('../fixtures/journals/runtime-completed-run.journal.json', import.meta.url),
    ),
    'utf8',
  ),
) as RuntimeEvent[];

function event(type: string, payload: Record<string, unknown>): RuntimeEvent {
  const [first] = journal;
  if (first === undefined) throw new Error('the captured journal fixture is empty');
  return { ...first, type, payload };
}

function harness(): {
  projector: RuntimeUiProjector;
  view: { postEvent: ReturnType<typeof vi.fn> };
} {
  const view = {
    postEvent: vi.fn().mockResolvedValue(undefined),
    postResult: vi.fn().mockResolvedValue(undefined),
    postError: vi.fn().mockResolvedValue(undefined),
  };
  const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
  const projector = new RuntimeUiProjector(
    () => view as unknown as ChatViewProvider,
    logger as unknown as OutputLogger,
    REQUEST_ID,
  );
  return { projector, view };
}

function requested(invocation: Record<string, unknown>): RuntimeEvent {
  return event('tool.requested', {
    invocation,
    invocationId: 'invocation-0001',
    operation: String(invocation.operation ?? ''),
    toolName: String(invocation.toolName ?? ''),
  });
}

/**
 * What the tool trail tells a user while the agent works.
 *
 * Before this, every line read "workspace.files · read" whatever the agent was
 * reading. That is indistinguishable from twenty identical calls, and gives a
 * person watching no way to tell progress from a loop.
 *
 * The trail is now one TOOL_ROW per call, updated in place: the subject rides
 * on that row rather than on a RUNTIME_PHASE description.
 */
describe('the tool trail names what each call is about', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('names the file being read, not just the tool', () => {
    const { projector, view } = harness();

    projector.project(
      requested({
        toolName: 'workspace.files',
        operation: 'read',
        arguments: { path: 'src/app.ts' },
      }),
    );

    expect(view.postEvent).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'TOOL_ROW', verb: 'Reading', subject: 'app.ts' }),
      REQUEST_ID,
    );
  });

  it('names the command being run', () => {
    const { projector, view } = harness();

    projector.project(
      requested({
        toolName: 'workspace.command',
        operation: 'execute',
        arguments: { command: 'npm test' },
      }),
    );

    expect(view.postEvent).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'TOOL_ROW', subject: 'npm test' }),
      REQUEST_ID,
    );
  });

  it('says how many further files a transaction touches', () => {
    const { projector, view } = harness();

    projector.project(
      requested({
        toolName: 'workspace.files',
        operation: 'transaction',
        arguments: {
          operations: [{ path: 'src/a.ts' }, { path: 'src/b.ts' }, { path: 'src/c.ts' }],
        },
      }),
    );

    expect(view.postEvent).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'TOOL_ROW', subject: 'a.ts', meta: '2 more' }),
      REQUEST_ID,
    );
  });

  it('names the tool when the arguments name nothing', () => {
    // Honest rather than invented. A fabricated subject would read as a fact.
    const { projector, view } = harness();

    projector.project(
      requested({ toolName: 'runtime.journal', operation: 'list', arguments: { limit: 20 } }),
    );

    expect(view.postEvent).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'TOOL_ROW', subject: 'runtime.journal · list' }),
      REQUEST_ID,
    );
  });

  it('still reports the call when no invocation was carried at all', () => {
    // Older events, and any produced by a path that does not attach the
    // invocation, must not blank the trail.
    const { projector, view } = harness();

    projector.project(
      event('tool.requested', {
        invocationId: 'invocation-0001',
        operation: 'read',
        toolName: 'workspace.files',
      }),
    );

    expect(view.postEvent).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'TOOL_ROW', callId: 'invocation-0001', subject: '' }),
      REQUEST_ID,
    );
  });
});

/**
 * What the panel says when a call finishes.
 *
 * It used to say "succeeded · 412 bytes in 38 ms" for everything. That pair
 * cannot tell a failing build from a passing one — both produce output of much
 * the same size in much the same time.
 */
describe('the tool trail says what a finished call did', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  function completed(payload: Record<string, unknown>): RuntimeEvent {
    return event('tool.completed', {
      invocationId: 'invocation-0001',
      receipt: { durationMs: 38, outputBytes: 412 },
      status: 'succeeded',
      ...payload,
    });
  }

  it('reports the exit status of a command', () => {
    const { projector, view } = harness();
    projector.project(
      requested({ toolName: 'workspace.command', operation: 'execute', arguments: {} }),
    );
    vi.clearAllMocks();

    projector.project(
      completed({
        status: 'failed',
        outcome: { kind: 'code', label: '', value: 2, reason: '' },
      }),
    );

    expect(view.postEvent).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'TOOL_ROW', state: 'failed', meta: 'exit 2' }),
      REQUEST_ID,
    );
  });

  it('reports how many things a call found, and what they were', () => {
    const { projector, view } = harness();
    projector.project(
      requested({ toolName: 'workspace.services', operation: 'list', arguments: {} }),
    );
    vi.clearAllMocks();

    projector.project(
      completed({ outcome: { kind: 'count', label: 'services', value: 3, reason: '' } }),
    );

    expect(view.postEvent).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'TOOL_ROW', state: 'done', meta: '3 services' }),
      REQUEST_ID,
    );
  });

  it('shows the reason a call refused', () => {
    const { projector, view } = harness();
    projector.project(requested({ toolName: 'runtime.board', operation: 'post', arguments: {} }));
    vi.clearAllMocks();

    projector.project(
      completed({
        status: 'failed',
        outcome: { kind: 'reason', label: '', value: 0, reason: 'the run already ended' },
      }),
    );

    expect(view.postEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'TOOL_ROW',
        state: 'failed',
        reason: 'the run already ended',
      }),
      REQUEST_ID,
    );
  });

  it('says nothing extra when the outcome and receipt say nothing', () => {
    // The old byte count is gone on purpose: it cannot tell a failure from a
    // success, so a quiet call now has an empty meta rather than a false fact.
    const { projector, view } = harness();
    projector.project(requested({ toolName: 'runtime.journal', operation: 'list', arguments: {} }));
    vi.clearAllMocks();

    projector.project(completed({ outcome: { kind: 'none', label: '', value: 0, reason: '' } }));

    expect(view.postEvent).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'TOOL_ROW', state: 'done', meta: '' }),
      REQUEST_ID,
    );
  });

  it('treats an event carrying no outcome at all as done', () => {
    const { projector, view } = harness();
    projector.project(requested({ toolName: 'runtime.journal', operation: 'list', arguments: {} }));
    vi.clearAllMocks();

    projector.project(completed({}));

    expect(view.postEvent).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'TOOL_ROW', state: 'done', meta: '' }),
      REQUEST_ID,
    );
  });
});

describe('a stopped run', () => {
  it('tells the card the run stopped without posting an answer', async () => {
    const view = { postResult: vi.fn(), postError: vi.fn(), postEvent: vi.fn() };
    const projector = new RuntimeUiProjector(
      () => view as unknown as ChatViewProvider,
      { info: vi.fn() } as unknown as OutputLogger,
      REQUEST_ID,
    );

    projector.project(
      requested({ toolName: 'workspace.files', operation: 'read', arguments: { path: 'a.ts' } }),
    );

    const controller = new AbortController();
    controller.abort();
    await projector.settleStopped(controller.signal);

    const lastRow = view.postEvent.mock.calls
      .map(([event]) => event)
      .filter((event) => event?.type === 'TOOL_ROW')
      .pop();
    expect(lastRow).toEqual(expect.objectContaining({ state: 'stopped' }));
    expect(view.postResult).not.toHaveBeenCalled();
    expect(view.postError).not.toHaveBeenCalled();
    expect(view.postEvent).toHaveBeenCalledWith({ type: 'STOPPED' }, REQUEST_ID);
  });
});

describe('live usage', () => {
  it('posts the running total of every model call', () => {
    const { projector, view } = harness();

    projector.project(event('run.usage', { turnInputTokens: 100, turnOutputTokens: 5 }));
    projector.project(event('run.usage', { turnInputTokens: 200, turnOutputTokens: 10 }));
    projector.project(event('run.usage', { costMicros: 3 }));

    expect(view.postEvent).toHaveBeenCalledTimes(2);
    expect(view.postEvent).toHaveBeenLastCalledWith(
      { type: 'USAGE', usage: { promptTokens: 300, completionTokens: 15, contextTokens: 210 } },
      REQUEST_ID,
    );
  });
});

describe('the step allowance', () => {
  const budget = (modelTurns: number): RuntimeEvent =>
    event('run.budget.updated', { usage: { modelTurns }, limits: { maxModelTurns: 10 } });

  it('warns once when a fifth of the steps is left', () => {
    const { projector, view } = harness();
    projector.project(budget(7));
    expect(view.postEvent).not.toHaveBeenCalled();
    projector.project(budget(8));
    projector.project(budget(9));
    expect(view.postEvent).toHaveBeenCalledTimes(1);
    expect(view.postEvent).toHaveBeenCalledWith(
      expect.objectContaining({ label: 'Steps left: 2' }),
      REQUEST_ID,
    );
  });

  it('says nothing for an event without limits', () => {
    const { projector, view } = harness();
    projector.project(event('run.budget.updated', {}));
    expect(view.postEvent).not.toHaveBeenCalled();
  });
});
