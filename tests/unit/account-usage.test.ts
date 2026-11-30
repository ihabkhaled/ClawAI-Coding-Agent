import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => ({
  l10n: {
    t: (message: string, ...values: unknown[]) =>
      message.replace(/\{(\d)\}/gu, (_, index: string) => String(values[Number(index)])),
  },
  env: { language: 'en-US' },
}));

import { BackendRequestError, BackendSessionExpiredError } from '../../src/backend/backend-errors';
import { fetchCreditWallet } from '../../src/backend/credit-wallet-client';
import { AccountEpoch } from '../../src/core/account-epoch';
import { creditSummary, formatMicroUsd } from '../../src/core/account-usage';
import { ExtensionState, type ExtensionSnapshot } from '../../src/core/extension-state';
import { createRuntimeSnapshot } from '../../src/core/runtime/runtime-event-reducer';
import { parseHeadlessArgs } from '../../src/headless/headless-args';
import { runHeadlessCli } from '../../src/headless/headless-cli';
import { accountUsageRows } from '../../src/services/account-usage-wording';
import {
  refreshAccountUsage,
  refreshConversationData,
} from '../../src/services/agent-data-service';
import { UsageRefresher } from '../../src/services/usage-refresher';
import { accountUsageTooltip } from '../../src/views/status-bar-controller';

import type { BackendClient } from '../../src/backend/backend-client';
import type { Usage } from '../../src/backend/contracts';
import type { CreditWallet } from '../../src/backend/credit-wallet.types';

const usage: Usage = {
  day: { used: 1_200, limit: 20_000, remaining: 18_800, periodKey: 'd' },
  week: { used: 5_000, limit: 60_000, remaining: 55_000, periodKey: 'w' },
  month: { used: 9_000, limit: null, remaining: null, periodKey: 'm' },
  features: [],
};

const wallet: CreditWallet = {
  grantMicroUsd: 1_700_000,
  purchasedMicroUsd: 500_000,
  reservedMicroUsd: 0,
  availableMicroUsd: 2_200_000,
  periodGrantMicroUsd: 2_000_000,
  periodKey: '2026-11',
  grantResetsAt: '2026-12-01T00:00:00.000Z',
  adminBypass: false,
  meteringEnabled: true,
  freeAllowance: {
    limit: 10,
    used: 3,
    remaining: 7,
    resetsAt: '2026-12-01T00:00:00.000Z',
    meterUsedPercent: 35,
  },
};

const reply = (value: unknown) => () => Promise.resolve(value as never);

afterEach(() => {
  vi.useRealTimers();
});

describe('the credit numbers, as the web billing page states them', () => {
  it('shows what is left, and what the monthly credit has used', () => {
    expect(creditSummary(wallet)).toEqual({
      kind: 'balance',
      availableMicroUsd: 2_200_000,
      usedMicroUsd: 300_000,
      grantMicroUsd: 2_000_000,
    });
  });

  it.each([
    [{ adminBypass: true }, 'admin'],
    [{ meteringEnabled: false }, 'unmetered'],
    [{ periodGrantMicroUsd: 0, purchasedMicroUsd: 0 }, 'none'],
  ])('reads %o as %s', (patch, kind) => {
    expect(creditSummary({ ...wallet, ...patch }).kind).toBe(kind);
  });

  it.each([
    [2_200_000, '$2.20'],
    [1_005_000, '$1.01'],
    [0, '$0.00'],
    [1_234, '$0.0012'],
    [-5_000_000, '-$5.00'],
  ])('formats %i micro-dollars as %s', (micro, text) => {
    expect(formatMicroUsd(micro, 'en-US')).toBe(text);
  });

  it('survives a locale the machine does not know', () => {
    expect(formatMicroUsd(1_000_000, 'not a locale')).toContain('1.00');
  });
});

describe('fetchCreditWallet', () => {
  it('reads the wallet, ignoring fields a newer server adds', async () => {
    const read = await fetchCreditWallet(reply({ ...wallet, extra: true }));

    expect(read?.availableMicroUsd).toBe(2_200_000);
  });

  it.each([
    ['an older server', () => Promise.reject(new BackendRequestError('nope', 404, false))],
    ['a broken answer', () => Promise.reject(new Error('unreadable'))],
  ])('shows nothing on %s', async (_label, request) => {
    await expect(fetchCreditWallet(request)).resolves.toBeUndefined();
  });

  it('still reports a session that has ended', async () => {
    await expect(
      fetchCreditWallet(() => Promise.reject(new BackendSessionExpiredError())),
    ).rejects.toBeInstanceOf(BackendSessionExpiredError);
  });
});

describe('refreshing the numbers', () => {
  function setup() {
    const state = new ExtensionState({
      connected: true,
      generationQueue: { active: [], capacity: 2, pending: [] },
      runtime: createRuntimeSnapshot(),
    } as unknown as ExtensionSnapshot);
    const backend = {
      listThreads: () => Promise.resolve([]),
      getUsage: vi.fn(() => Promise.resolve(usage)),
      usageRequest: vi.fn(reply(wallet)),
    } as unknown as BackendClient;
    return { state, backend };
  }

  it('brings the wallet with the usage after a conversation turn', async () => {
    const { state, backend } = setup();

    await refreshConversationData(backend, 5, state, new AccountEpoch());

    expect(state.snapshot.usage).toEqual(usage);
    expect(state.snapshot.wallet?.freeAllowance?.used).toBe(3);
  });

  it('can refresh only the usage, and never writes it into another account', async () => {
    const { state, backend } = setup();
    await refreshAccountUsage(backend, state);
    expect(state.snapshot.wallet).toBeDefined();

    const stale = setup();
    const pending = refreshAccountUsage(stale.backend, stale.state);
    stale.state.update({ user: { id: 'someone-else' } as never });
    await pending;
    expect(stale.state.snapshot.usage).toBeUndefined();

    const signedOut = setup();
    signedOut.state.update({ connected: false });
    await refreshAccountUsage(signedOut.backend, signedOut.state);
    expect(signedOut.backend.getUsage).not.toHaveBeenCalled();
  });

  it('refreshes on focus at most every 30 seconds, and shortly after a run ends', async () => {
    vi.useFakeTimers();
    const refresh = vi.fn(() => Promise.reject(new Error('offline')));
    const { state } = setup();
    const running = (count: number): void => {
      state.update({
        generationQueue: {
          active: Array.from({ length: count }),
          capacity: 2,
          pending: [],
        } as never,
      });
    };
    const refresher = new UsageRefresher(state, refresh);

    refresher.onFocus();
    refresher.onFocus();
    await vi.advanceTimersByTimeAsync(0);
    expect(refresh).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(30_000);
    refresher.onFocus();
    await vi.advanceTimersByTimeAsync(0);
    expect(refresh).toHaveBeenCalledTimes(2);

    running(2);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(refresh).toHaveBeenCalledTimes(2);
    running(1);
    running(0);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(refresh).toHaveBeenCalledTimes(3);

    running(1);
    running(0);
    refresher.dispose();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(refresh).toHaveBeenCalledTimes(3);
  });
});

describe('the rows the panel, the tooltip and the usage report show', () => {
  it('lists day, week, month, credit and free requests', () => {
    const rows = accountUsageRows(usage, wallet, 'en-US');

    expect(rows.map((row) => row.label)).toEqual([
      'Tokens today',
      'Tokens this week',
      'Tokens this month',
      'Connector credit',
      'Free requests',
    ]);
    expect(rows.map((row) => row.value)).toEqual([
      '1,200 of 20,000',
      '5,000 of 60,000',
      '9,000, no limit',
      '$2.20 left; $0.30 of $2.00 used this month',
      '3 of 10 used · 35% of free credit used · resets Dec 1, 2026',
    ]);
  });

  it('shows only the token windows against a server with no wallet', () => {
    expect(accountUsageRows(usage, undefined, 'en-US')).toHaveLength(3);
    expect(accountUsageRows(undefined, undefined, 'en-US')).toEqual([]);
  });

  it.each([
    [{ adminBypass: true, freeAllowance: null }, 'Unlimited (administrator)'],
    [{ meteringEnabled: false, freeAllowance: null }, 'Not metered'],
    [
      { periodGrantMicroUsd: 0, purchasedMicroUsd: 0, freeAllowance: null },
      'No connector credit on this plan',
    ],
  ])('words the credit of %o', (patch, value) => {
    expect(accountUsageRows(usage, { ...wallet, ...patch }, 'en-US').at(-1)?.value).toBe(value);
  });

  it('leaves out a free meter and a limit it was not given', () => {
    const rows = accountUsageRows(
      usage,
      {
        ...wallet,
        freeAllowance: {
          limit: null,
          used: 2,
          remaining: null,
          resetsAt: 'x',
          meterUsedPercent: null,
        },
      },
      'en-US',
    );

    expect(rows.at(-1)?.value).toBe('2 used');
  });

  it('puts the same numbers in the status bar tooltip', () => {
    const lines = accountUsageTooltip({ usage, wallet } as ExtensionSnapshot);

    expect(lines).toContain('Tokens this week: 5,000 of 60,000');
    expect(lines).toContain('Connector credit: $2.20 left');
  });
});

describe('clawai --usage', () => {
  const environment = { CLAW_TOKEN: 'token-under-test' };
  function server(walletStatus = 200) {
    const paths: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        paths.push(new URL(url).pathname);
        return Promise.resolve(
          url.endsWith('/auth/me/usage')
            ? new Response(JSON.stringify(usage))
            : new Response(JSON.stringify(wallet), { status: walletStatus }),
        );
      }),
    );
    return paths;
  }

  async function run(argv: string[]) {
    const out: string[] = [];
    const code = await runHeadlessCli(
      argv,
      environment,
      { stdout: (text) => out.push(text), stderr: (text) => out.push(text) },
      { cwd: process.cwd() },
    );
    return { code, out: out.join('') };
  }

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('needs no prompt and starts no run', () => {
    expect(parseHeadlessArgs(['--usage'], {}, process.cwd())).toEqual({
      kind: 'account-usage',
      request: { backendUrl: undefined, json: false },
    });
  });

  it('prints the billing page numbers and where to upgrade', async () => {
    const paths = server();

    const { code, out } = await run(['--usage']);

    expect(code).toBe(0);
    expect(paths).toEqual(['/api/v1/auth/me/usage', '/api/v1/credit/me']);
    expect(out).toContain('Tokens today: 1200 of 20000');
    expect(out).toContain('Tokens this month: 9000, no limit');
    expect(out).toContain('Connector credit: $2.20 left; $0.30 of $2.00 used this month');
    expect(out).toContain('Free requests: 3 of 10 used · 35% of free credit used');
    expect(out).toContain('Billing: https://claw-ai.co/billing');
  });

  it('prints JSON, without a wallet on an older server', async () => {
    server(404);

    const { code, out } = await run(['--usage', '--json']);

    expect(code).toBe(0);
    expect(JSON.parse(out)).toEqual({ usage });
  });

  it('is exit 3 without a credential', async () => {
    const code = await runHeadlessCli(
      ['--usage'],
      {},
      { stdout: () => undefined, stderr: () => undefined },
      { cwd: process.cwd() },
    );

    expect(code).toBe(3);
  });
});
