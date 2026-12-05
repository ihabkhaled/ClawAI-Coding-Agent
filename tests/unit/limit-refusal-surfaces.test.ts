import { beforeEach, describe, expect, it, vi } from 'vitest';

const host = vi.hoisted(() => ({
  warnings: vi.fn((_message: string, ..._labels: string[]): Promise<string | undefined> =>
    Promise.resolve(undefined),
  ),
  errors: vi.fn((_message: string) => Promise.resolve(undefined)),
  opened: vi.fn((_uri: unknown) => Promise.resolve(true)),
  statusBarItem: {
    text: '',
    tooltip: '',
    command: undefined,
    show: vi.fn(),
  },
}));

vi.mock('vscode', () => ({
  l10n: {
    t: (message: string, ...values: unknown[]) =>
      `l10n:${message.replace(/\{(\d)\}/gu, (_, index: string) => String(values[Number(index)]))}`,
  },
  window: {
    showWarningMessage: host.warnings,
    showErrorMessage: host.errors,
    createStatusBarItem: () => host.statusBarItem,
  },
  StatusBarAlignment: { Right: 2 },
  // No settings written: the connection resolves to ClawAI Cloud and notifications stay as toasts.
  workspace: { getConfiguration: () => ({ get: () => undefined, inspect: () => undefined }) },
  env: { openExternal: host.opened },
  Uri: { parse: (value: string) => value },
}));

import {
  agentOperationErrorMessage,
  connectionOperationErrorMessage,
} from '../../src/backend/backend-error-message';
import { throwBackendResponseError } from '../../src/backend/backend-response';
import { classifyBackendFailure } from '../../src/backend/backend-retry';
import { CompareLaneAccumulator } from '../../src/core/compare-lane-accumulator';
import { RuntimeStreamClosedError } from '../../src/core/runtime/runtime-stream-resume';
import { RuntimeHttpError } from '../../src/headless/runtime-http-error';
import { httpVision } from '../../src/sdk/vision-port-http';
import { AgentExecutionPresenter } from '../../src/services/agent-execution-presenter';
import { withFailureNotice, withLimitNotice } from '../../src/services/command-failure-notice';
import { offerLimitAction } from '../../src/services/limit-refusal-notice';
import { describeSubAgentFailure } from '../../src/services/runtime-sub-agent-executor';
import { RuntimeUiProjector } from '../../src/services/runtime-ui-projection';
import { subAgentEndStatus } from '../../src/services/sub-agent-limit';

import type { BackendRequestError } from '../../src/backend/backend-errors';
import type { ResponseLease } from '../../src/backend/response-lease';
import type { RuntimeEvent } from '../../src/core/runtime/runtime-protocol.schemas';

const frontend = (): string => 'https://claw-ai.co';

function lease(status: number, body: string): ResponseLease {
  return {
    response: new Response(body, { status }),
    release: () => undefined,
    signal: new AbortController().signal,
  };
}

async function refusal(status: number, code: string): Promise<BackendRequestError> {
  const body = JSON.stringify({ statusCode: status, message: 'refused', code });
  return throwBackendResponseError(lease(status, body)).catch(
    (error: unknown) => error as BackendRequestError,
  );
}

async function flush(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('a limit refusal from the backend', () => {
  it.each([
    [429, 'QUOTA_WEEKLY_EXCEEDED'],
    [429, 'PLAN_DAILY_MESSAGE_LIMIT_EXCEEDED'],
    [402, 'PAYG_CREDIT_EXHAUSTED'],
    [403, 'PLAN_TRIAL_EXPIRED'],
  ])('keeps the code of HTTP %i %s and is never retried', async (status, code) => {
    const error = await refusal(status, code);

    expect(error.refusalCode).toBe(code);
    expect(error.message).toBe(`refused (${code})`);
    expect(error.retryable).toBe(false);
    expect(classifyBackendFailure(error)).toEqual({ retry: false });
  });

  it('still redacts an authorization code a body carries in `code`', async () => {
    const grant = 'aB3dE6gH9jK2mN5pQ8sT1vW4yZ7cF0hJ';
    const error = await refusal(400, grant);

    expect(error.message).toBe('refused ([REDACTED])');
    expect(error.message).not.toContain(grant);
  });

  it('keeps an ordinary 429 retryable and without a refusal code', async () => {
    const error = await refusal(429, 'PROVIDER_RATE_LIMITED');

    expect(error.refusalCode).toBeUndefined();
    expect(error.retryable).toBe(true);
    expect(classifyBackendFailure(error).retry).toBe(true);
  });

  it('is shown as the translated limit sentence, in both message paths', async () => {
    const error = await refusal(429, 'QUOTA_DAILY_EXCEEDED');

    for (const message of [
      agentOperationErrorMessage(error),
      connectionOperationErrorMessage(error),
    ]) {
      expect(message).toMatch(/^l10n:You have used today’s tokens \(QUOTA_DAILY_EXCEEDED\)/u);
    }
  });

  it('reads the code a chat stream error carries', () => {
    const error = Object.assign(new Error('Insufficient credit'), {
      metadata: { code: 'PAYG_CREDIT_EXHAUSTED' },
    });

    expect(agentOperationErrorMessage(error)).toContain('credit is used up');
  });

  it('translates the stream the server kept closing', () => {
    expect(agentOperationErrorMessage(new RuntimeStreamClosedError())).toBe(
      'l10n:ClawAI live stream closed before the request completed.',
    );
  });

  it('keeps the code of a comparison refused while it streams', () => {
    const lanes = new CompareLaneAccumulator('m1');
    lanes.apply({ laneId: 'm1:A:a', type: 'CONTENT_DELTA', delta: 'x' });

    let thrown: unknown;
    try {
      lanes.apply({ type: 'ERROR', description: 'no', errorCode: 'QUOTA_MONTHLY_EXCEEDED' });
    } catch (error: unknown) {
      thrown = error;
    }

    expect(agentOperationErrorMessage(thrown)).toContain('QUOTA_MONTHLY_EXCEEDED');
  });
});

describe('the limit action', () => {
  it('opens the billing page from the upgrade button', async () => {
    host.warnings.mockResolvedValueOnce('l10n:Upgrade plan');

    offerLimitAction('QUOTA_WEEKLY_EXCEEDED', frontend);
    await flush();

    expect(host.warnings.mock.calls[0]?.slice(1)).toEqual(['l10n:Upgrade plan']);
    expect(host.opened).toHaveBeenCalledWith('https://claw-ai.co/billing');
  });

  it.each([
    ['PAYG_CREDIT_EXHAUSTED', ['l10n:Add credit']],
    ['PAYG_FREE_ALLOWANCE_EXHAUSTED', ['l10n:Upgrade plan', 'l10n:Add credit']],
  ])('offers the right buttons for %s', async (code, labels) => {
    offerLimitAction(code, frontend);
    await flush();

    expect(host.warnings.mock.calls[0]?.slice(1)).toEqual(labels);
    expect(host.opened).not.toHaveBeenCalled();
  });

  it.each(['PAYG_PRICING_UNAVAILABLE', 'PAYG_MODEL_UNPRICED', 'CONNECTOR_DOWN', undefined])(
    'sells nothing for %s',
    async (code) => {
      offerLimitAction(code, frontend);
      await flush();

      expect(host.warnings).not.toHaveBeenCalled();
    },
  );

  it('goes to the status bar instead of a toast when suppressed, never dropped', async () => {
    offerLimitAction('QUOTA_WEEKLY_EXCEEDED', frontend, () => true);
    await flush();

    expect(host.warnings).not.toHaveBeenCalled();
    expect(host.statusBarItem.show).toHaveBeenCalledTimes(1);
    expect(host.statusBarItem.tooltip).toContain('l10n:Upgrade plan');
    expect(host.statusBarItem.command).toMatchObject({
      command: 'vscode.open',
      arguments: ['https://claw-ai.co/billing'],
    });
  });

  it('still returns false for a code that is not a limit, even when suppressed', async () => {
    expect(offerLimitAction('CONNECTOR_DOWN', frontend, () => true)).toBe(false);
    expect(host.statusBarItem.show).not.toHaveBeenCalled();
  });

  it('replaces the plain error of a failed command', async () => {
    const error = await refusal(429, 'QUOTA_DAILY_EXCEEDED');

    await withFailureNotice(() => Promise.reject(error));
    await flush();

    expect(host.errors).not.toHaveBeenCalled();
    expect(host.warnings).toHaveBeenCalledTimes(1);
    expect(host.warnings.mock.calls[0]?.[0]).toContain('today’s tokens');
  });

  it('is offered when a run ends paused on spent credit', async () => {
    const postError = vi.fn(() => Promise.resolve());
    const offer = vi.fn();
    const projector = new RuntimeUiProjector(
      () => ({ postError }) as never,
      { info: () => undefined } as never,
      'request-1',
      offer,
    );
    projector.project({
      type: 'run.paused',
      payload: { reason: { code: 'PAYG_CREDIT_EXHAUSTED', message: 'Insufficient credit' } },
    } as unknown as RuntimeEvent);

    await projector.settle();

    expect(postError).toHaveBeenCalledWith(
      expect.stringContaining('credit is used up (PAYG_CREDIT_EXHAUSTED)'),
      'request-1',
    );
    expect(offer).toHaveBeenCalledWith('PAYG_CREDIT_EXHAUSTED');
  });
});

describe('the edit lane’s run summary on a limit', () => {
  it('is the translated limit sentence, and the failure still goes to the caller', async () => {
    const error = await refusal(429, 'QUOTA_WEEKLY_EXCEEDED');
    const snapshot = { agentRuns: {} as Record<string, unknown> };
    const state = {
      snapshot,
      update: (patch: object) => Object.assign(snapshot, patch),
    };
    const runs = {
      run: (_input: unknown, callbacks: { onPhase: (run: object) => void }) => {
        callbacks.onPhase({ phase: 'failed', files: [], summary: 'Weekly token quota exceeded' });
        return Promise.reject(error);
      },
    };
    const presenter = new AgentExecutionPresenter(
      runs as never,
      state as never,
      () => null,
      () => undefined,
    );

    await expect(
      presenter.execute({} as never, new AbortController().signal, 'request-1'),
    ).rejects.toBe(error);

    expect(snapshot.agentRuns['request-1']).toMatchObject({
      phase: 'failed',
      summary: expect.stringContaining('this week’s tokens (QUOTA_WEEKLY_EXCEEDED)'),
    });
  });
});

describe('compaction and side questions on a limit', () => {
  it('shows the limit warning instead of a failed command', async () => {
    const error = await refusal(429, 'PLAN_DAILY_MESSAGE_LIMIT_EXCEEDED');

    await expect(withLimitNotice(() => Promise.reject(error))).resolves.toBeUndefined();

    expect(host.warnings.mock.calls[0]?.[0]).toContain('PLAN_DAILY_MESSAGE_LIMIT_EXCEEDED');
  });

  it('leaves any other failure to the caller', async () => {
    const error = new Error('the summary model is gone');

    await expect(withLimitNotice(() => Promise.reject(error))).rejects.toBe(error);
    expect(host.warnings).not.toHaveBeenCalled();
  });
});

describe('sub-agents and SDK tools on a limit', () => {
  it('does not let the coordinator retry a task the account refused', () => {
    const payload = { reason: { code: 'QUOTA_WEEKLY_EXCEEDED', message: 'Weekly quota' } };

    expect(subAgentEndStatus(payload)).toBe('blocked');
    expect(subAgentEndStatus({ reason: { code: 'MODEL_ERROR', message: 'x' } })).toBe('failed');
    expect(describeSubAgentFailure(payload)).toContain('QUOTA_WEEKLY_EXCEEDED');
  });

  it('says what ran out when a vision question is refused', async () => {
    const port = httpVision(
      'https://claw.test/api/v1',
      () => 't',
      () => Promise.resolve(new Response('{"code":"QUOTA_DAILY_EXCEEDED"}', { status: 429 })),
    );

    const error = await port.models().catch((thrown: unknown) => thrown);

    expect((error as Error).message).toContain('today’s tokens (QUOTA_DAILY_EXCEEDED)');
    expect(error).not.toBeInstanceOf(RuntimeHttpError);
  });
});
