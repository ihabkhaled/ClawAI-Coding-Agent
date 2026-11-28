import { describe, expect, it, vi } from 'vitest';

import { RuntimeStuckError } from '../../src/core/runtime/runtime-repetition';
import { STUCK_MESSAGE_PATTERN } from '../../src/core/runtime/runtime-repetition.constants';
import { RuntimeRunService } from '../../src/services/runtime-run-service';
import { RuntimeToolDispatcher } from '../../src/services/runtime-tool-dispatcher';

import type { RuntimeEvent } from '../../src/core/runtime/runtime-protocol.schemas';
import type {
  RuntimeJsonObject,
  ToolDefinition,
  ToolInvocation,
  ToolResult,
} from '../../src/core/runtime/runtime-tool-contracts';

const epochs = { account: 1, workspace: 2, target: 3, policy: 4 };
const RUN_ID = 'run_01JZZZZZZZZZZZZZZZZZZZZZZZ';
const TURN_ID = 'turn_01JZZZZZZZZZZZZZZZZZZZZZZ';
const NUDGE_AT = 4;
const STUCK_AT = 16;

function definition(name: string): ToolDefinition {
  return {
    schemaVersion: '2.0',
    name,
    version: '1.0',
    description: 'Test tool.',
    operations: ['read', 'create'],
    riskClasses: ['inspect'],
    targetIds: ['target:primary'],
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['path'],
      properties: { path: { type: 'string' } },
    },
  };
}
const definitions = [definition('workspace.files'), definition('http.request')];
const budget = {
  maxModelTurns: 100,
  maxToolCalls: 100,
  maxToolRounds: 100,
  maxRepairAttempts: 1,
  maxRuntimeMs: 60_000,
  maxOutputBytes: 1_000_000,
  maxToolResultBytes: 1_000_000,
};
const keep = { action: 'continue' as const, nextTurnId: 'turn_01JZZZZZZZZZZZZZZZZZZZZZZY' };

let counter = 0;
function call(
  operation: string,
  args: RuntimeJsonObject,
  toolName = 'workspace.files',
): ToolInvocation {
  counter += 1;
  const id = String(counter).padStart(4, '0');
  return {
    schemaVersion: '2.0',
    invocationId: `inv_01JZZZZZZZZZZZZZZZZZZZ${id}`,
    runId: RUN_ID,
    turnId: TURN_ID,
    toolName,
    toolVersion: '1.0',
    operation,
    arguments: args,
    targetId: 'target:primary',
    epochs,
    idempotencyKey: `idem_01JZZZZZZZZZZZZZZZZZZZ${id}`,
    requestedAt: '2026-08-02T08:00:00.000Z',
  };
}
/** A different call every time: the identical-call guard never sees a repeat. */
const nextRead = (toolName = 'workspace.files'): ToolInvocation =>
  call('read', { path: `src/file-${String(counter + 1)}.ts` }, toolName);

/** Paths starting with `ok/` succeed; every other call fails with one cause. */
function executorFailingWith(message: () => string) {
  return vi.fn(async (invocation: ToolInvocation) => {
    if (String(invocation.arguments.path).startsWith('ok/')) {
      return { structured: { files: 3 }, modelText: 'three files' };
    }
    throw new Error(message());
  });
}
/** The cause stays the same while ids and times in the sentence keep changing. */
let attempt = 0;
const flaky = (): string => {
  attempt += 1;
  return `worker pid ${String(1_000 + attempt)} lost its lock at 10:15:${String(10 + (attempt % 50))}`;
};

function dispatcherFor(
  execute: ReturnType<typeof executorFailingWith>,
  decision: 'allow' | 'deny' = 'allow',
): RuntimeToolDispatcher {
  let now = 1_000;
  return new RuntimeToolDispatcher({
    runId: RUN_ID,
    turnId: TURN_ID,
    epochs,
    definitions,
    budget,
    startedAtMs: now,
    currentEpochs: () => epochs,
    policy: {
      evaluate: async () => ({ decision, code: 'USER_DENIED', message: 'The user denied it.' }),
    },
    executor: { execute },
    now: () => {
      now += 10;
      return now;
    },
    receiptId: () => 'receipt_01JZZZZZZZZZZZZZZZZZZZZZ',
  });
}

async function dispatchTimes(
  dispatcher: RuntimeToolDispatcher,
  count: number,
  next: () => ToolInvocation = nextRead,
): Promise<ToolResult[]> {
  const results: ToolResult[] = [];
  for (let index = 0; index < count; index += 1) {
    results.push(await dispatcher.dispatch(next(), keep));
  }
  return results;
}

describe('panel no-progress detection', () => {
  it('tells the model to change strategy when different calls keep failing the same way', async () => {
    const execute = executorFailingWith(flaky);
    const dispatcher = dispatcherFor(execute);

    const results = await dispatchTimes(dispatcher, NUDGE_AT);

    expect(execute).toHaveBeenCalledTimes(NUDGE_AT);
    expect(results.slice(0, -1).map((result) => result.modelText)).toEqual(
      Array.from({ length: NUDGE_AT - 1 }, () => undefined),
    );
    expect(results.at(-1)).toMatchObject({
      status: 'failed',
      error: { code: 'TOOL_EXECUTION_FAILED' },
      modelText: expect.stringMatching(/change strategy/iu),
    });
  });

  it('never withholds a call, and ends the run as stuck only at the stuck count', async () => {
    const execute = executorFailingWith(flaky);
    const dispatcher = dispatcherFor(execute);

    await dispatchTimes(dispatcher, STUCK_AT - 1);
    expect(() => {
      dispatcher.throwIfStuck();
    }).not.toThrow();

    await dispatchTimes(dispatcher, 1);

    expect(execute).toHaveBeenCalledTimes(STUCK_AT);
    expect(() => {
      dispatcher.throwIfStuck();
    }).toThrow(
      expect.objectContaining({
        code: 'RUNTIME_RUN_STUCK',
        info: expect.objectContaining({ tool: 'workspace.files', times: STUCK_AT }),
      }),
    );
  });

  it('starts over after a successful change, but not after a successful read', async () => {
    const dispatcher = dispatcherFor(executorFailingWith(flaky));
    await dispatchTimes(dispatcher, NUDGE_AT - 1);

    await dispatcher.dispatch(call('read', { path: 'ok/notes.md' }), keep);
    const [afterRead] = await dispatchTimes(dispatcher, 1);
    expect(afterRead?.modelText).toMatch(/change strategy/iu);

    await dispatcher.dispatch(call('create', { path: 'ok/fix.ts' }), keep);
    const afterChange = await dispatchTimes(dispatcher, NUDGE_AT - 1);
    expect(afterChange.every((result) => result.modelText === undefined)).toBe(true);
  });

  it('does not read a refused identical call as progress', async () => {
    const dispatcher = dispatcherFor(executorFailingWith(flaky));
    const same = () => call('create', { path: 'src/x.ts' });
    const [, , refused] = await dispatchTimes(dispatcher, 3, same);
    expect(refused?.structured).toMatchObject({ repeatedCall: true, times: 3 });

    const later = await dispatchTimes(dispatcher, 2);

    expect(later.at(-1)?.modelText).toMatch(/change strategy/iu);
  });

  it('counts rejected arguments, which never reach the executor', async () => {
    const execute = executorFailingWith(flaky);
    const dispatcher = dispatcherFor(execute);
    let wrong = 0;
    const badArguments = () => {
      wrong += 1;
      return call('read', { path: 'src', surplus: String(wrong) });
    };

    const results = await dispatchTimes(dispatcher, STUCK_AT, badArguments);

    expect(execute).not.toHaveBeenCalled();
    expect(results[NUDGE_AT - 1]).toMatchObject({
      error: { code: 'TOOL_ARGUMENTS_INVALID' },
      modelText: expect.stringMatching(/change strategy/iu),
    });
    expect(() => {
      dispatcher.throwIfStuck();
    }).toThrow(RuntimeStuckError);
  });

  it.each([
    'Commit was not approved after staged-diff review',
    'EACCES: permission denied, open /workspace/secret',
    'ClawAI command execution was cancelled.',
  ])('never advises a retry, or stops the run, over "%s"', async (message) => {
    const dispatcher = dispatcherFor(executorFailingWith(() => message));

    const results = await dispatchTimes(dispatcher, STUCK_AT + 4);

    expect(results.every((result) => result.modelText === undefined)).toBe(true);
    expect(() => {
      dispatcher.throwIfStuck();
    }).not.toThrow();
  });

  it('adds nothing to a call the policy denied', async () => {
    const dispatcher = dispatcherFor(executorFailingWith(flaky), 'deny');

    const result = await dispatcher.dispatch(nextRead(), keep);

    expect(result).toMatchObject({ status: 'denied', error: { code: 'USER_DENIED' } });
    expect(result.modelText).toBeUndefined();
  });

  it('adds nothing to a call the user cancelled', async () => {
    const controller = new AbortController();
    const execute = vi.fn(async () => {
      controller.abort(new Error('cancelled'));
      throw new Error('stopped');
    });
    const dispatcher = dispatcherFor(execute);

    const result = await dispatcher.dispatch(nextRead(), keep, controller.signal);

    expect(result.status).toBe('cancelled');
    expect(result.modelText).toBeUndefined();
  });

  it('advises a polled tool that keeps failing but never ends the run over it', async () => {
    const dispatcher = dispatcherFor(executorFailingWith(flaky));

    const results = await dispatchTimes(dispatcher, STUCK_AT * 3, () => nextRead('http.request'));

    expect(results.at(-1)?.modelText).toMatch(/stop retrying/iu);
    expect(() => {
      dispatcher.throwIfStuck();
    }).not.toThrow();
  });
});

describe('panel run with no progress', () => {
  it('submits the advice, then fails the run with the existing stuck error', async () => {
    const submitted: ToolResult[] = [];
    const events: RuntimeEvent[] = [];
    let receipts = 0;
    const service = new RuntimeRunService({
      clock: { now: () => Date.now() },
      currentEpochs: () => epochs,
      eventSink: { publishBatch: (batch) => events.push(...batch) },
      executor: { execute: executorFailingWith(flaky) },
      policy: { evaluate: async () => ({ decision: 'allow' as const, code: 'OK', message: 'ok' }) },
      receiptId: () => {
        receipts += 1;
        return `receipt_01JZZZZZZZZZZZZZZZZZZZ${String(receipts).padStart(3, '0')}`;
      },
      transport: {
        cancel: async () => undefined,
        start: async () => ({ runId: RUN_ID }),
        submitResult: async (_runId, result) => {
          submitted.push(result);
        },
      },
    });
    await service.start({
      budget,
      definitions,
      epochs,
      threadId: 'thread_01JZZZZZZZZZZZZZZZZZZZZZ',
      clientRequestId: 'request_01JZZZZZZZZZZZZZZZZZZZZ',
      idempotencyKey: 'start_01JZZZZZZZZZZZZZZZZZZZZZZ',
      prompt: 'Fix the build.',
      manifestHash: `sha256:${'1'.repeat(64)}`,
      toolCatalogHash: `sha256:${'2'.repeat(64)}`,
      provider: 'fixture',
      model: 'fixture-model',
      runId: RUN_ID,
      turnId: TURN_ID,
    });
    for (let index = 0; index < STUCK_AT - 1; index += 1) {
      await service.dispatch(nextRead(), keep);
    }
    expect(service.hasActiveRun()).toBe(true);

    await expect(service.dispatch(nextRead(), keep)).rejects.toBeInstanceOf(RuntimeStuckError);

    expect(submitted).toHaveLength(STUCK_AT);
    expect(submitted.filter((result) => result.modelText !== undefined)).toHaveLength(
      STUCK_AT - NUDGE_AT + 1,
    );
    const failed = events.filter((event) => event.type === 'run.failed');
    expect(failed).toHaveLength(1);
    const reason = failed[0]?.payload.reason as { code: string; message: string };
    expect(reason.code).toBe('RUNTIME_RUN_STUCK');
    // The panel translates the stuck sentence by this pattern.
    expect(reason.message).toMatch(STUCK_MESSAGE_PATTERN);
    expect(service.hasActiveRun()).toBe(false);
  });
});
