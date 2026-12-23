import { describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => ({}));

import { CONNECTION_DEFAULT_MIGRATION_KEY } from '../../src/core/connection-default-migration';
import { commandSandboxWorks } from '../../src/infrastructure/command-sandbox-trial';
import {
  offerCommandSandbox,
  rememberSandboxOffer,
} from '../../src/services/command-sandbox-offer';
import { COMMAND_SANDBOX_OFFER_KEY } from '../../src/services/command-sandbox-offer.constants';

import type { CommandSandboxHost } from '../../src/core/command-sandbox.types';
import type { CommandSandboxOfferPorts } from '../../src/services/command-sandbox-offer.types';

function harness(
  state: Record<string, unknown> = {},
  overrides: Partial<CommandSandboxOfferPorts> = {},
) {
  const store = new Map<string, unknown>(Object.entries(state));
  const ports = {
    memory: {
      get: (key: string) => store.get(key),
      update: (key: string, value: string) => {
        store.set(key, value);
        return Promise.resolve();
      },
    },
    platform: 'linux' as NodeJS.Platform,
    trusted: () => true,
    modeChosen: () => false,
    works: vi.fn(() => Promise.resolve(true)),
    ask: vi.fn(() => Promise.resolve(true)),
    turnOn: vi.fn(() => Promise.resolve()),
    ...overrides,
  };
  return { ports, state: () => store.get(COMMAND_SANDBOX_OFFER_KEY) };
}

const PENDING = { [COMMAND_SANDBOX_OFFER_KEY]: 'pending' };

describe('rememberSandboxOffer', () => {
  it('marks a new installation as waiting for the offer', async () => {
    const { ports, state } = harness();
    await rememberSandboxOffer(ports.memory);
    expect(state()).toBe('pending');
  });

  it('settles an existing user at once, so nothing changes for them', async () => {
    const { ports, state } = harness({ [CONNECTION_DEFAULT_MIGRATION_KEY]: true });
    await rememberSandboxOffer(ports.memory);
    expect(state()).toBe('done');
    await offerCommandSandbox(ports);
    expect(ports.ask).not.toHaveBeenCalled();
  });

  it('keeps an earlier answer', async () => {
    const { ports, state } = harness({ [COMMAND_SANDBOX_OFFER_KEY]: 'done' });
    await rememberSandboxOffer(ports.memory);
    expect(state()).toBe('done');
  });
});

describe('offerCommandSandbox', () => {
  it('turns the sandbox on only after a yes, and never asks twice', async () => {
    const { ports } = harness(PENDING);
    await offerCommandSandbox(ports);
    await offerCommandSandbox(ports);
    expect(ports.ask).toHaveBeenCalledTimes(1);
    expect(ports.turnOn).toHaveBeenCalledTimes(1);
  });

  it('changes nothing after a no or a closed message', async () => {
    const { ports, state } = harness(PENDING, { ask: vi.fn(() => Promise.resolve(false)) });
    await offerCommandSandbox(ports);
    expect(ports.turnOn).not.toHaveBeenCalled();
    expect(state()).toBe('done');
  });

  it('waits for a trusted workspace', async () => {
    const { ports, state } = harness(PENDING, { trusted: () => false });
    await offerCommandSandbox(ports);
    expect(ports.works).not.toHaveBeenCalled();
    expect(state()).toBe('pending');
  });

  it('does not ask on Windows, after a choice, or where the sandbox does not work', async () => {
    for (const overrides of [
      { platform: 'win32' as const },
      { modeChosen: () => true },
      { works: vi.fn(() => Promise.resolve(false)) },
    ]) {
      const { ports, state } = harness(PENDING, overrides);
      await offerCommandSandbox(ports);
      expect(ports.ask).not.toHaveBeenCalled();
      expect(state()).toBe('done');
    }
  });
});

describe('commandSandboxWorks', () => {
  const host: CommandSandboxHost = {
    platform: 'linux',
    bubblewrap: true,
    sandboxExec: false,
    docker: true,
    homeDirectory: '/home/dev',
    temporaryDirectories: ['/tmp'],
    existingCredentialPaths: [],
  };

  it('needs a command to really finish inside the sandbox', async () => {
    const run = vi.fn(() => Promise.resolve({ exitCode: 0 } as never));
    expect(await commandSandboxWorks(host, run)).toBe(true);
    run.mockImplementation(() => Promise.resolve({ exitCode: 1 } as never));
    expect(await commandSandboxWorks(host, run)).toBe(false);
    run.mockImplementation(() => Promise.reject(new Error('spawn failed')));
    expect(await commandSandboxWorks(host, run)).toBe(false);
  });

  it('is false without trying when the machine has no sandbox of its own', async () => {
    const run = vi.fn();
    expect(await commandSandboxWorks({ ...host, bubblewrap: false }, run)).toBe(false);
    expect(run).not.toHaveBeenCalled();
  });
});
