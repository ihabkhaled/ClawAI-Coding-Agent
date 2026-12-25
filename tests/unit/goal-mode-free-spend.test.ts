import { beforeEach, describe, expect, it, vi } from 'vitest';

const informed = vi.hoisted(() => vi.fn());

vi.mock('vscode', () => ({
  l10n: { t: (message: string) => message },
  window: { showInformationMessage: informed },
  workspace: { getConfiguration: () => ({ get: () => undefined }) },
}));

import { goalModePorts } from '../../src/services/goal-mode-host';

const notice =
  'This goal costs you nothing extra (the model is included in your plan, or charging is off), so the spend limit does not apply; the turn and time limits do.';

const wallet = {
  grantMicroUsd: 0,
  purchasedMicroUsd: 0,
  reservedMicroUsd: 0,
  availableMicroUsd: 0,
  periodGrantMicroUsd: 0,
  periodKey: '2026-12',
  grantResetsAt: '2027-01-01',
  adminBypass: false,
  meteringEnabled: true,
};

interface Given {
  readonly wallet?: Record<string, unknown>;
  readonly covered?: boolean;
  readonly routingMode?: string;
  readonly noWallet?: boolean;
}

async function announce(given: Given): Promise<void> {
  const host = {
    backend: () => ({
      usageRequest: async () => {
        if (given.noWallet === true) throw new Error('not found');
        return Promise.resolve({ ...wallet, ...given.wallet });
      },
    }),
    configuration: {
      read: () => ({
        routingMode: given.routingMode ?? 'MANUAL_MODEL',
        selectedModel: 'OPENAI:gpt-x',
      }),
    },
    state: {
      snapshot: {
        models: [
          {
            key: 'OPENAI:gpt-x',
            provider: 'OPENAI',
            model: 'gpt-x',
            coveredByAllowance: given.covered,
          },
        ],
      },
    },
    logger: { warn: vi.fn() },
  };
  await goalModePorts(host as never).announceFreeSpend?.();
}

describe('a goal whose spend limit can never be reached', () => {
  beforeEach(() => {
    informed.mockClear();
  });

  it.each([
    ['the model is included in the plan', { covered: true }],
    ['charging is off', { wallet: { meteringEnabled: false } }],
    ['the account is not charged', { wallet: { adminBypass: true } }],
  ])('says so when %s', async (_label, given) => {
    await announce(given);

    expect(informed).toHaveBeenCalledExactlyOnceWith(notice);
  });

  it.each([
    ['the model is paid from credit', { covered: false }],
    ['the server does not say', {}],
    ['no wallet was read, so tokens are counted', { covered: true, noWallet: true }],
    ['the router picks the model', { covered: true, routingMode: 'AUTO' }],
  ])('says nothing when %s', async (_label, given) => {
    await announce(given);

    expect(informed).not.toHaveBeenCalled();
  });
});
