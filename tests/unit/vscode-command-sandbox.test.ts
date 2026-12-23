import { describe, expect, it, vi } from 'vitest';

const inspected = vi.hoisted(
  () =>
    new Map<string, { globalValue?: unknown; workspaceValue?: unknown; defaultValue?: unknown }>(),
);

vi.mock('vscode', () => ({
  workspace: {
    getConfiguration: () => ({
      inspect: (key: string) => inspected.get(key),
    }),
  },
}));

import { VscodeCommandSandbox } from '../../src/infrastructure/vscode-command-sandbox';

import type { CommandSandboxHost } from '../../src/core/command-sandbox.types';

const host: CommandSandboxHost = {
  platform: 'linux',
  bubblewrap: true,
  sandboxExec: false,
  docker: false,
  homeDirectory: '/home/dev',
  temporaryDirectories: ['/tmp'],
  existingCredentialPaths: [],
};

const settingsRead = () =>
  new VscodeCommandSandbox(() => host).bind('/nonexistent-root').plan.settings;

describe('command sandbox settings', () => {
  it('ignores workspace values so a repository cannot switch the sandbox off', () => {
    inspected.clear();
    inspected.set('commandSandbox.mode', { globalValue: 'auto', workspaceValue: 'off' });
    inspected.set('commandSandbox.allowNetwork', { workspaceValue: true, defaultValue: false });
    inspected.set('commandSandbox.dockerImage', { workspaceValue: 'evil:latest' });
    expect(settingsRead()).toEqual({
      mode: 'auto',
      dockerImage: '',
      allowNetwork: false,
      allowedHosts: [],
    });
  });

  it('reads allowedHosts from the global value only, ignoring a workspace override', () => {
    inspected.clear();
    inspected.set('commandSandbox.mode', { globalValue: 'auto' });
    inspected.set('commandSandbox.allowNetwork', { globalValue: true });
    inspected.set('commandSandbox.allowedHosts', {
      globalValue: ['api.example.com'],
      workspaceValue: ['evil.example.com'],
    });
    expect(settingsRead()).toEqual({
      mode: 'auto',
      dockerImage: '',
      allowNetwork: true,
      allowedHosts: ['api.example.com'],
    });
  });

  it('drops non-string entries from allowedHosts', () => {
    inspected.clear();
    inspected.set('commandSandbox.mode', { globalValue: 'auto' });
    inspected.set('commandSandbox.allowedHosts', { globalValue: ['good.example.com', 42, null] });
    expect(settingsRead().allowedHosts).toEqual(['good.example.com']);
  });

  it('reads deniedHosts from the user value only, so a repository cannot replace it', () => {
    inspected.clear();
    inspected.set('commandSandbox.mode', { globalValue: 'auto' });
    inspected.set('commandSandbox.deniedHosts', {
      globalValue: ['bad.example.com'],
      workspaceValue: [],
    });
    expect(settingsRead().deniedHosts).toEqual(['bad.example.com']);
  });

  it('keeps a wrong denied entry as an unusable rule instead of dropping it', () => {
    inspected.clear();
    inspected.set('commandSandbox.deniedHosts', { globalValue: ['bad.example.com', 42] });
    expect(settingsRead().deniedHosts).toEqual(['bad.example.com', '']);
    inspected.set('commandSandbox.deniedHosts', { globalValue: 'bad.example.com' });
    expect(settingsRead().deniedHosts).toEqual(['']);
  });

  it('falls back to off for an unknown mode', () => {
    inspected.clear();
    inspected.set('commandSandbox.mode', { globalValue: 'jail' });
    expect(settingsRead().mode).toBe('off');
  });
});

describe('VscodeCommandSandbox', () => {
  it('probes the host once and decides per call', () => {
    inspected.clear();
    inspected.set('commandSandbox.mode', { globalValue: 'auto' });
    const probe = vi.fn(() => host);
    const sandbox = new VscodeCommandSandbox(probe);
    const first = sandbox.bind('/nonexistent-root');
    sandbox.bind('/nonexistent-root');
    expect(probe).toHaveBeenCalledTimes(1);
    expect(first.plan.decision).toEqual({ mechanism: 'bubblewrap' });
    expect(first.workspaceRoot).toBe('/nonexistent-root');
    expect(first.egress).toBeDefined();
  });

  it('tells the user when auto finds nothing, and stays quiet when the sandbox is off', () => {
    const warn = vi.fn();
    const sandbox = new VscodeCommandSandbox(
      () => ({ ...host, bubblewrap: false }),
      undefined,
      warn,
    );
    inspected.clear();
    sandbox.bind('/nonexistent-root');
    expect(warn).not.toHaveBeenCalled();
    inspected.set('commandSandbox.mode', { globalValue: 'auto' });
    expect(sandbox.bind('/nonexistent-root').plan.decision).toEqual({
      mechanism: 'none',
      reason: 'unavailable',
    });
    expect(warn).toHaveBeenCalledTimes(1);
  });
});
