import { describe, expect, it, vi } from 'vitest';

const shown = vi.hoisted(() => ({
  choices: [] as (string | undefined)[],
  messages: [] as string[],
  updates: [] as unknown[][],
}));

vi.mock('vscode', () => ({
  ConfigurationTarget: { Global: 1 },
  l10n: {
    t: (text: string, ...args: unknown[]) =>
      text.replace(/\{(\d+)\}/g, (_match, index: string) => String(args[Number(index)])),
  },
  window: {
    showWarningMessage: (message: string) => {
      shown.messages.push(message);
      return Promise.resolve(shown.choices.shift());
    },
  },
  workspace: {
    getConfiguration: () => ({
      update: (...args: unknown[]) => {
        shown.updates.push(args);
        return Promise.resolve();
      },
    }),
  },
}));

import { commandSandboxReport, decideCommandSandbox } from '../../src/core/command-sandbox';

import type {
  CommandSandboxHost,
  CommandSandboxSettings,
} from '../../src/core/command-sandbox.types';

const base: CommandSandboxHost = {
  platform: 'linux',
  bubblewrap: true,
  sandboxExec: false,
  docker: false,
  homeDirectory: '/home/dev',
  temporaryDirectories: ['/tmp'],
  existingCredentialPaths: [],
};
const defaults: CommandSandboxSettings = {
  mode: 'auto',
  explicit: false,
  dockerImage: '',
  allowNetwork: false,
  allowedHosts: [],
};

describe('the default decision on fake hosts', () => {
  it('confines on Linux and macOS with the network off', () => {
    const linux = decideCommandSandbox(defaults, base);
    expect(linux).toEqual({ mechanism: 'bubblewrap' });
    const mac = decideCommandSandbox(defaults, {
      ...base,
      platform: 'darwin',
      bubblewrap: false,
      sandboxExec: true,
    });
    expect(mac).toEqual({ mechanism: 'seatbelt' });
    const report = commandSandboxReport({ settings: defaults, host: base, decision: linux });
    expect(report).toMatchObject({ sandbox: 'bubblewrap', network: 'off' });
  });

  it('does not refuse on Windows or a bare computer, and says so in the result', () => {
    const windows = { ...base, platform: 'win32' as const, bubblewrap: false };
    const decision = decideCommandSandbox(defaults, windows);
    expect(decision).toEqual({ mechanism: 'none', reason: 'unavailable' });
    const report = commandSandboxReport({ settings: defaults, host: windows, decision });
    expect(report.sandbox).toBe('none');
    expect(report.filesystem).toBe('unconfined');
    expect(report.detail).toContain('runs with your own permissions');
  });

  it('respects an explicit off', () => {
    expect(decideCommandSandbox({ ...defaults, mode: 'off', explicit: true }, base)).toEqual({
      mechanism: 'none',
      reason: 'disabled',
    });
  });
});

describe('askAfterSandboxBlock', () => {
  const load = async () => {
    vi.resetModules();
    shown.choices.length = 0;
    shown.messages.length = 0;
    shown.updates.length = 0;
    return (await import('../../src/infrastructure/command-sandbox-notice')).askAfterSandboxBlock;
  };

  it('changes nothing unless the person says yes, and asks about the network once', async () => {
    const ask = await load();
    shown.choices.push('Keep it off');
    await ask('network');
    await ask('network');
    expect(shown.messages).toHaveLength(1);
    expect(shown.messages[0]).toContain('Nothing was run outside the sandbox');
    expect(shown.updates).toEqual([]);
  });

  it('turns the network on only after an explicit yes, in the user settings', async () => {
    const ask = await load();
    shown.choices.push('Allow network');
    await ask('network');
    expect(shown.updates).toEqual([['commandSandbox.allowNetwork', true, 1]]);
  });

  it('turns the sandbox off only after an explicit yes, for a write or a failed start', async () => {
    const ask = await load();
    shown.choices.push('Keep it on', 'Turn the sandbox off');
    await ask('write');
    expect(shown.updates).toEqual([]);
    await ask('start');
    expect(shown.updates).toEqual([['commandSandbox.mode', 'off', 1]]);
  });
});
