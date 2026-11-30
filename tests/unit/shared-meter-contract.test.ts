import { afterEach, describe, expect, it, vi } from 'vitest';

import { BackendRequestError } from '../../src/backend/backend-errors';
import { HeadlessTransport } from '../../src/headless/headless-transport';
import { RuntimeHttpError } from '../../src/headless/runtime-http-error';
import { BackendRuntimeTransport } from '../../src/infrastructure/backend-runtime-transport';
import { createAgent } from '../../src/sdk/create-agent';
import { COMPLETED, readCall, scriptedRuns } from '../helpers/scripted-runs';

import type { RuntimeCommandBinding } from '../../src/backend/backend-client.types';
import type { ToolResult } from '../../src/core/runtime/runtime-tool-contracts';
import type { HeadlessStreamEvent } from '../../src/headless/headless-session.types';
import type { HeadlessRunRequest } from '../../src/headless/headless-transport.types';
import type { RuntimeTransportPort } from '../../src/sdk/agent-sdk.types';

const TERMINAL = new RuntimeHttpError(
  '/results',
  409,
  '{"code":"RUNTIME_TRANSITION_DENIED","message":"Runtime transition was denied: RUN_TERMINAL"}',
);

const ending = (type: string, code: string): HeadlessStreamEvent => ({
  type,
  payload: { reason: { code, message: 'the server’s words' } },
});

async function run(transport: RuntimeTransportPort, autoContinue = 2) {
  return createAgent({
    auth: { token: 'test-token-abc' },
    workspaceRoot: process.cwd(),
    transport,
  }).run('build it', { autoContinue });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the server contract: how a refused run ends', () => {
  it.each([
    ['run.failed', 'QUOTA_DAILY_EXCEEDED'],
    ['run.failed', 'QUOTA_WEEKLY_EXCEEDED'],
    ['run.failed', 'QUOTA_MONTHLY_EXCEEDED'],
    ['run.failed', 'PLAN_TRIAL_EXPIRED'],
    ['run.failed', 'MODEL_NOT_ALLOWED_FOR_PLAN'],
    ['run.failed', 'MODEL_NOT_EXPOSED'],
    ['run.failed', 'ENTITLEMENTS_UNAVAILABLE'],
    ['run.paused', 'PAYG_PRICING_UNAVAILABLE'],
    ['run.paused', 'PAYG_SOME_NEWER_REFUSAL'],
  ])('names the code of %s %s in the headless result', async (type, code) => {
    const runtime = scriptedRuns([[ending(type, code)]]);

    const result = await run(runtime.transport);

    expect(runtime.starts).toHaveLength(1);
    expect(result.outcome).toBe('failed');
    expect(result.error).toContain(code);
  });

  it('offers no purchase for a credit refusal that credit cannot fix', async () => {
    const result = await run(
      scriptedRuns([[ending('run.paused', 'PAYG_PRICING_UNAVAILABLE')]]).transport,
    );

    expect(result.error).not.toContain('/billing');
  });

  it('reads the ending from the stream when a later command finds the run terminal', async () => {
    const runtime = scriptedRuns([
      [readCall(1), readCall(2), ending('run.failed', 'QUOTA_WEEKLY_EXCEEDED')],
      [COMPLETED],
    ]);
    const submitResult = vi.fn(() => Promise.reject(TERMINAL));

    const result = await run({ ...runtime.transport, submitResult });

    // The ending says why; no tool is run for a dead run and no new run is started.
    expect(submitResult).toHaveBeenCalledTimes(1);
    expect(runtime.starts).toHaveLength(1);
    expect(result).toMatchObject({
      outcome: 'failed',
      terminalEvent: 'run.failed',
      limitCode: 'QUOTA_WEEKLY_EXCEEDED',
    });
  });

  it('still says the run was refused when the results post carries the code itself', async () => {
    const runtime = scriptedRuns([[readCall(1)]]);
    const refused = new RuntimeHttpError(
      '/results',
      429,
      '{"code":"QUOTA_DAILY_EXCEEDED"}',
      undefined,
      'QUOTA_DAILY_EXCEEDED',
    );

    const result = await run({
      ...runtime.transport,
      submitResult: () => Promise.reject(refused),
    });

    expect(runtime.starts).toHaveLength(1);
    expect(result.limitCode).toBe('QUOTA_DAILY_EXCEEDED');
    expect(result.error).toContain('QUOTA_DAILY_EXCEEDED');
  });

  it('lets the editor wait for the stream’s ending instead of failing on RUN_TERMINAL', async () => {
    const submitRuntimeResult = vi.fn(() =>
      Promise.reject(
        new BackendRequestError(
          'Runtime transition was denied: RUN_TERMINAL (RUNTIME_TRANSITION_DENIED)',
          409,
          false,
        ),
      ),
    );
    const binding: RuntimeCommandBinding = {
      threadId: 'thread-id-0001',
      runId: 'run-id-0001',
      generation: 'generation-id-0001',
      epochs: { account: 1, workspace: 1, target: 1, policy: 1 },
    };
    const transport = new BackendRuntimeTransport(
      () => ({
        cancelRuntime: vi.fn(),
        startRuntime: vi.fn(),
        steerRuntime: vi.fn(),
        openRuntimeStream: vi.fn(),
        submitRuntimeResult,
      }),
      { delete: async () => undefined, load: async () => binding, save: async () => undefined },
    );
    const result = { receipt: { receiptId: 'receipt:1' } } as unknown as ToolResult;

    await expect(
      transport.submitResult('run-id-0001', result, new AbortController().signal),
    ).resolves.toBeUndefined();

    submitRuntimeResult.mockRejectedValueOnce(
      new BackendRequestError('Runtime transition was denied: STALE_CLAIM', 409, false),
    );
    await expect(
      transport.submitResult('run-id-0001', result, new AbortController().signal),
    ).rejects.toThrow('STALE_CLAIM');
  });
});

describe('a start the server already received', () => {
  it('is explained, not repeated, when an older server refuses the retry', async () => {
    const answers = [
      new Response('{"message":"unavailable"}', { status: 503 }),
      new Response(
        '{"code":"RUNTIME_REPLAY_CONFLICT","message":"Runtime replay conflicts with stored state"}',
        { status: 409 },
      ),
    ];
    const fetcher = vi.fn(() => Promise.resolve(answers.shift() ?? new Response('{}')));
    vi.stubGlobal('fetch', fetcher);
    const transport = new HeadlessTransport('https://claw.test/api/v1', {
      sleep: () => Promise.resolve(),
    });

    const error = await transport
      .startRun('t', {} as HeadlessRunRequest)
      .catch((thrown: unknown) => thrown);

    expect(fetcher).toHaveBeenCalledTimes(2);
    expect((error as Error).message).toContain('START_REPLAY_CONFLICT');
    expect((error as Error).message).toContain('check the thread');
    expect((error as RuntimeHttpError).status).toBe(409);
  });

  it('never retries a start the account refused', async () => {
    const fetcher = vi.fn(() =>
      Promise.resolve(
        new Response('{"code":"PLAN_DAILY_MESSAGE_LIMIT_EXCEEDED"}', { status: 429 }),
      ),
    );
    vi.stubGlobal('fetch', fetcher);

    await expect(
      new HeadlessTransport('https://claw.test/api/v1').startRun('t', {} as HeadlessRunRequest),
    ).rejects.toThrow('PLAN_DAILY_MESSAGE_LIMIT_EXCEEDED');

    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});
