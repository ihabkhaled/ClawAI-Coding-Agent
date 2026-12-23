import { describe, expect, it } from 'vitest';

import {
  commandSandboxReport,
  decideCommandSandbox,
  sandboxRefusesCommand,
} from '../../src/core/command-sandbox';

import type {
  CommandSandboxHost,
  CommandSandboxSettings,
} from '../../src/core/command-sandbox.types';

const host = (overrides: Partial<CommandSandboxHost> = {}): CommandSandboxHost => ({
  platform: 'linux',
  bubblewrap: false,
  sandboxExec: false,
  docker: false,
  homeDirectory: '/home/dev',
  temporaryDirectories: ['/tmp'],
  existingCredentialPaths: [],
  ...overrides,
});

const settings = (overrides: Partial<CommandSandboxSettings> = {}): CommandSandboxSettings => ({
  mode: 'auto',
  dockerImage: '',
  allowNetwork: false,
  allowedHosts: [],
  ...overrides,
});

describe('decideCommandSandbox', () => {
  it('is none/disabled when the mode is off, even on a capable host', () => {
    expect(decideCommandSandbox(settings({ mode: 'off' }), host({ bubblewrap: true }))).toEqual({
      mechanism: 'none',
      reason: 'disabled',
    });
  });

  it('auto picks bubblewrap on Linux and seatbelt on macOS', () => {
    expect(decideCommandSandbox(settings(), host({ bubblewrap: true })).mechanism).toBe(
      'bubblewrap',
    );
    expect(
      decideCommandSandbox(settings(), host({ platform: 'darwin', sandboxExec: true })).mechanism,
    ).toBe('seatbelt');
  });

  it('does not take bwrap on a non-Linux platform', () => {
    expect(
      decideCommandSandbox(settings(), host({ platform: 'darwin', bubblewrap: true })),
    ).toEqual({ mechanism: 'none', reason: 'unavailable' });
  });

  it('auto falls back to docker only when an image is configured', () => {
    const windows = host({ platform: 'win32', docker: true });
    expect(decideCommandSandbox(settings(), windows)).toEqual({
      mechanism: 'none',
      reason: 'unavailable',
    });
    expect(decideCommandSandbox(settings({ dockerImage: 'node:22' }), windows).mechanism).toBe(
      'docker',
    );
    expect(decideCommandSandbox(settings({ dockerImage: '   ' }), windows).mechanism).toBe('none');
  });

  it('a named mechanism the host lacks is required-unavailable, never a downgrade', () => {
    for (const mode of ['bubblewrap', 'seatbelt', 'docker'] as const) {
      const decision = decideCommandSandbox(settings({ mode }), host({ platform: 'win32' }));
      expect(decision).toEqual({ mechanism: 'none', reason: 'required-unavailable' });
      expect(sandboxRefusesCommand(decision)).toBe(true);
    }
    expect(
      decideCommandSandbox(settings({ mode: 'docker', dockerImage: 'x' }), host({ docker: true })),
    ).toEqual({ mechanism: 'docker' });
  });
});

describe('commandSandboxReport', () => {
  it('reports none honestly, with the reason', () => {
    const report = commandSandboxReport({
      settings: settings(),
      host: host(),
      decision: { mechanism: 'none', reason: 'unavailable' },
    });
    expect(report).toMatchObject({ sandbox: 'none', filesystem: 'unconfined', network: 'on' });
    expect(report.detail).toContain('No sandbox mechanism');
    expect(sandboxRefusesCommand({ mechanism: 'none', reason: 'unavailable' })).toBe(false);
  });

  it('reports the network state the settings chose', () => {
    const decision = { mechanism: 'bubblewrap' } as const;
    expect(commandSandboxReport({ settings: settings(), host: host(), decision })).toMatchObject({
      sandbox: 'bubblewrap',
      filesystem: 'workspace',
      network: 'off',
    });
    expect(
      commandSandboxReport({ settings: settings({ allowNetwork: true }), host: host(), decision })
        .network,
    ).toBe('on');
    expect(sandboxRefusesCommand(decision)).toBe(false);
  });

  it('says the proxy is the only way out when domain rules apply', () => {
    for (const rules of [{ allowedHosts: ['api.example.com'] }, { deniedHosts: ['bad.example'] }]) {
      for (const mechanism of ['bubblewrap', 'seatbelt'] as const) {
        const report = commandSandboxReport({
          settings: settings({ allowNetwork: true, ...rules }),
          host: host(),
          decision: { mechanism },
        });
        expect(report.network).toBe('listed-hosts');
        expect(report.detail).toContain('only way out is a local proxy');
      }
    }
  });

  it('admits docker cannot apply domain rules, and reports the network as off', () => {
    const report = commandSandboxReport({
      settings: settings({ allowNetwork: true, allowedHosts: ['api.example.com'] }),
      host: host(),
      decision: { mechanism: 'docker' },
    });
    expect(report.network).toBe('off');
    expect(report.detail).toContain('cannot be enforced for docker');
  });

  it('ignores domain rules while the network is off', () => {
    const report = commandSandboxReport({
      settings: settings({ allowedHosts: ['api.example.com'] }),
      host: host(),
      decision: { mechanism: 'bubblewrap' },
    });
    expect(report.network).toBe('off');
    expect(report.detail).not.toContain('proxy');
  });

  it('says the network is fully open when it is on with no rule', () => {
    const report = commandSandboxReport({
      settings: settings({ allowNetwork: true }),
      host: host(),
      decision: { mechanism: 'bubblewrap' },
    });
    expect(report.network).toBe('on');
    expect(report.detail).toContain('fully open');
  });
});

// E14: each sentence below was shown true or false in a Linux container (see the E14 report).
describe('commandSandboxReport states what the sandbox does not stop', () => {
  const report = (mechanism: 'bubblewrap' | 'seatbelt' | 'docker', allowNetwork = false) =>
    commandSandboxReport({
      settings: settings({ allowNetwork, dockerImage: 'node:22' }),
      host: host(),
      decision: { mechanism },
    }).detail;

  it('says other readable files stay readable, and that .git and .vscode are writable', () => {
    for (const mechanism of ['bubblewrap', 'seatbelt'] as const) {
      expect(report(mechanism)).toContain('every other file you can read it can read too');
      expect(report(mechanism)).toContain('.git and .vscode');
    }
  });

  it('says docker shares only the workspace and drops other writes', () => {
    expect(report('docker')).toContain('home folder and its keys are not there');
    expect(report('docker')).toContain('thrown away');
  });

  it('says an open network under bubblewrap reaches programs on this computer', () => {
    expect(report('bubblewrap', true)).toContain('listening on this computer');
  });

  it('says which sockets are hidden when the network is off, and that others are not', () => {
    expect(report('bubblewrap')).toContain('sockets under /run');
    expect(report('bubblewrap')).toContain('sockets in other folders can still be reached');
  });
});
