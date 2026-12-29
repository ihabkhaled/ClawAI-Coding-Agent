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
import { RUNTIME_EMPTY_TURN_SUMMARY } from '../../src/services/runtime-ui-projection.constants';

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

function template(): RuntimeEvent {
  const first = journal[0];
  if (first === undefined) {
    throw new Error('the captured journal fixture is empty');
  }
  return first;
}

function event(type: string, payload: Record<string, unknown> = {}): RuntimeEvent {
  return { ...template(), type, payload };
}

function harness() {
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
  return { projector, view, logger };
}

describe('runtime UI projection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('says in the card when a rate-limited model is replaced', () => {
    const { projector, view } = harness();
    projector.modelFallback('OLLAMA/a', 'GEMINI/b');

    expect(view.postEvent).toHaveBeenCalledWith(
      {
        type: 'RUNTIME_PHASE',
        label: 'Switched model',
        description: 'OLLAMA/a is rate limited; continuing on GEMINI/b',
      },
      REQUEST_ID,
    );
  });

  it('streams every delta to the owning request and finishes with the whole answer', async () => {
    const { projector, view } = harness();
    projector.project(event('model.delta', { text: 'The rules directory ' }));
    projector.project(event('model.delta', { text: 'contains 7 files.' }));
    projector.project(event('run.completed'));
    await projector.settle();

    expect(view.postEvent).toHaveBeenCalledTimes(2);
    expect(view.postEvent).toHaveBeenNthCalledWith(
      1,
      { type: 'CONTENT_DELTA', delta: 'The rules directory ' },
      REQUEST_ID,
    );
    expect(view.postResult).toHaveBeenCalledWith(
      { content: 'The rules directory contains 7 files.' },
      REQUEST_ID,
    );
    expect(view.postError).not.toHaveBeenCalled();
  });

  const notes = (view: ReturnType<typeof harness>['view']) =>
    view.postEvent.mock.calls
      .map(([posted]) => posted as { type: string })
      .filter((posted) => posted.type === 'TOOL_NOTE');

  it('posts one note, and no Summary line, for a turn that only narrates', () => {
    const { projector, view } = harness();
    projector.project(event('model.summary', { turnId: 'turn-0001', summary: 'Reading it.' }));

    expect(view.postEvent.mock.calls).toEqual([
      [{ type: 'TOOL_NOTE', turnId: 'turn-0001', text: 'Reading it.' }, REQUEST_ID],
    ]);
  });

  it('posts no note for the answer turn, whose summary repeats the answer', () => {
    const { projector, view } = harness();
    projector.project(event('model.delta', { turnId: 'turn-0002', text: 'Done.\nMore.' }));
    projector.project(event('model.summary', { turnId: 'turn-0002', summary: 'Done.' }));

    expect(notes(view)).toEqual([]);
    expect(view.postEvent).toHaveBeenCalledTimes(1);
  });

  it('posts no note for a turn with no text', () => {
    const { projector, view } = harness();
    projector.project(
      event('model.summary', { turnId: 'turn-0003', summary: RUNTIME_EMPTY_TURN_SUMMARY }),
    );

    expect(view.postEvent).not.toHaveBeenCalled();
  });

  it('redacts a secret in a note', () => {
    const { projector, view } = harness();
    projector.project(
      event('model.summary', { turnId: 'turn-0004', summary: 'Using api_key=not-a-real-value' }),
    );

    expect(JSON.stringify(notes(view))).not.toContain('not-a-real-value');
    expect(JSON.stringify(notes(view))).toContain('[REDACTED]');
  });

  it('reports a terminal failure with its stable reason instead of leaving the card running', async () => {
    const { projector, view } = harness();
    projector.project(
      event('run.failed', {
        reason: { code: 'CONNECTOR_CONFIG_FETCH_FAILED', message: 'Internal server error' },
      }),
    );
    await projector.settle();

    expect(view.postResult).not.toHaveBeenCalled();
    expect(view.postError).toHaveBeenCalledWith(
      'Internal server error (CONNECTOR_CONFIG_FETCH_FAILED)',
      REQUEST_ID,
    );
  });

  it('still terminalizes when a failure carries no reason', async () => {
    const { projector, view } = harness();
    projector.project(event('run.failed'));
    await projector.settle();

    expect(view.postError).toHaveBeenCalledWith(
      'The ClawAI run failed without a reported reason.',
      REQUEST_ID,
    );
  });

  it('fails loudly when the stream ends without any terminal event', async () => {
    // The run must never be left silently unfinished: the card would keep its
    // placeholder forever once the generation settled and released the binding.
    const { projector, view } = harness();
    projector.project(event('model.delta', { text: 'partial' }));
    await projector.settle();

    expect(view.postResult).not.toHaveBeenCalled();
    expect(view.postError).toHaveBeenCalledWith(
      'The ClawAI run ended without reporting a result.',
      REQUEST_ID,
    );
  });

  it('keeps a cancelled run visible with whatever it had produced', async () => {
    const { projector, view } = harness();
    projector.project(event('model.delta', { text: 'half an answer' }));
    projector.project(event('run.cancelled'));
    await projector.settle();

    expect(view.postResult).toHaveBeenCalledWith(
      { content: 'half an answer\n\nThe ClawAI run was cancelled.' },
      REQUEST_ID,
    );
  });

  it('says so when a run completes without producing an answer', async () => {
    const { projector, view } = harness();
    projector.project(event('run.completed'));
    await projector.settle();

    expect(view.postResult).toHaveBeenCalledWith(
      { content: 'The ClawAI run finished without producing an answer.' },
      REQUEST_ID,
    );
  });

  it('terminalizes exactly once however often it is settled', async () => {
    const { projector, view } = harness();
    projector.project(event('run.completed'));
    await projector.settle();
    await projector.settle();
    await projector.settle();

    expect(view.postResult).toHaveBeenCalledTimes(1);
    expect(view.postError).not.toHaveBeenCalled();
  });

  it('projects a phase change as an activity label and ignores empty deltas', async () => {
    // `run.phase` is the name the protocol actually emits. This test asserted
    // `phase.changed`, a name that exists nowhere, and passed for it — so
    // phase never reached the panel and nothing said so.
    const { projector, view } = harness();
    projector.project(event('run.phase', { phase: 'Reading workspace' }));
    projector.project(event('model.delta', { text: '' }));
    projector.project(event('model.delta', {}));

    expect(view.postEvent).toHaveBeenCalledTimes(1);
    expect(view.postEvent).toHaveBeenCalledWith(
      { type: 'RUNTIME_PHASE', label: 'Reading workspace', description: '' },
      REQUEST_ID,
    );
  });

  it('shows the tool trail so a working run does not look like a hung one', () => {
    const { projector, view } = harness();
    projector.project(
      event('tool.requested', {
        invocationId: 'invocation_1',
        toolName: 'workspace.files',
        operation: 'list',
      }),
    );
    projector.project(event('tool.started', { invocationId: 'invocation_1' }));
    projector.project(
      event('tool.completed', {
        invocationId: 'invocation_1',
        status: 'succeeded',
        receipt: { durationMs: 42, outputBytes: 1_024 },
      }),
    );

    // One row per call, updated in place: `tool.started` adds nothing, and the
    // receipt's byte count is gone on purpose — it cannot tell a pass from a fail.
    expect(view.postEvent.mock.calls.map(([envelope]) => envelope)).toEqual([
      expect.objectContaining({
        type: 'TOOL_ROW',
        callId: 'invocation_1',
        state: 'running',
        subject: '',
        reason: '',
      }),
      expect.objectContaining({
        type: 'TOOL_ROW',
        callId: 'invocation_1',
        state: 'done',
        reason: '',
      }),
    ]);
  });

  it('ignores tool progress for an invocation it never saw requested', () => {
    const { projector, view } = harness();
    projector.project(event('tool.started', { invocationId: 'invocation_unknown' }));

    expect(view.postEvent).not.toHaveBeenCalled();
  });

  it('says when the run is waiting on the person and what they decided', () => {
    // A run blocked on the approval dialog used to show nothing at all, which
    // is exactly what a hang looks like.
    const { projector, view } = harness();
    projector.approval('waiting', 'read target:workspace');
    projector.approval('approved', 'read target:workspace');

    expect(view.postEvent.mock.calls.map(([envelope]) => envelope)).toEqual([
      {
        type: 'RUNTIME_PHASE',
        label: 'Waiting for your approval',
        description: 'read target:workspace',
      },
      {
        type: 'RUNTIME_PHASE',
        label: 'You approved this step',
        description: 'read target:workspace',
      },
    ]);
  });

  it('records a rejected step', () => {
    const { projector, view } = harness();
    projector.approval('rejected', 'write target:workspace');

    expect(view.postEvent).toHaveBeenCalledWith(
      {
        type: 'RUNTIME_PHASE',
        label: 'You rejected this step',
        description: 'write target:workspace',
      },
      REQUEST_ID,
    );
  });

  it('drives the captured journal end to end', async () => {
    const { projector, view } = harness();
    for (const entry of journal) {
      projector.project(entry);
    }
    await projector.settle();

    expect(view.postResult).toHaveBeenCalledWith(
      { content: 'The rules directory contains 7 files.' },
      REQUEST_ID,
    );
  });
  it('reports a refused run as a result, not as a silence', async () => {
    // A tool the user denied, or a mode that forbids it, ends the run exactly as
    // intended. The panel used to answer that with "The ClawAI run ended without
    // reporting a result", because run.blocked was not counted as terminal — and
    // the run service publishes that one locally, where the backend never sees
    // it and so never streams it back.
    const posted: { content?: string; error?: string } = {};
    const projector = new RuntimeUiProjector(
      () =>
        ({
          postEvent: async () => undefined,
          postResult: async (result: { content: string }) => {
            posted.content = result.content;
          },
          postError: async (message: string) => {
            posted.error = message;
          },
        }) as never,
      { info: () => undefined } as never,
      'request-blocked',
    );

    projector.project(terminalEvent('run.blocked'));
    await projector.settle();

    expect(posted.error).toBeUndefined();
    expect(posted.content).toContain('not permitted');
  });
});

function terminalEvent(type: string): never {
  return {
    schemaVersion: '2.0',
    eventId: `event-${type}`,
    runId: 'run-blocked-0001',
    sequence: 1,
    timestamp: '2026-08-06T19:00:00.000Z',
    type,
    visibility: 'user',
    sensitivity: 'workspace',
    epochs: { account: 1, workspace: 1, target: 1, policy: 1 },
    payload: {},
  } as never;
}
