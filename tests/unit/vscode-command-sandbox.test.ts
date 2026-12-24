import { describe, expect, it, vi } from 'vitest';

const inspected = vi.hoisted(
  () =>
    new Map<
      string,
      {
        globalValue?: unknown;
        workspaceValue?: unknown;
        defaultValue?: unknown;
        policyValue?: unknown;
      }
    >(),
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

const works = () => Promise.resolve(true);

const settingsRead = () =>
  new VscodeCommandSandbox(() => host, undefined, undefined, undefined, works).bind(
    '/nonexistent-root',
  ).plan.settings;

describe('command sandbox settings', () => {
  it('ignores workspace values so a repository cannot switch the sandbox off', () => {
    inspected.clear();
    inspected.set('commandSandbox.mode', { globalValue: 'auto', workspaceValue: 'off' });
    inspected.set('commandSandbox.allowNetwork', { workspaceValue: true, defaultValue: false });
    inspected.set('commandSandbox.dockerImage', { workspaceValue: 'evil:latest' });
    expect(settingsRead()).toEqual({
      mode: 'auto',
      explicit: true,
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
      explicit: true,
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

  it('reads an unknown mode as auto, the stricter reading, and counts it as chosen', () => {
    inspected.clear();
    inspected.set('commandSandbox.mode', { globalValue: 'jail' });
    expect(settingsRead()).toMatchObject({ mode: 'auto', explicit: true });
  });
});

describe('VscodeCommandSandbox', () => {
  it('probes the host once and decides per call', () => {
    inspected.clear();
    inspected.set('commandSandbox.mode', { globalValue: 'auto' });
    const probe = vi.fn(() => host);
    const sandbox = new VscodeCommandSandbox(probe, undefined, undefined, undefined, works);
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
      undefined,
      works,
    );
    inspected.clear();
    inspected.set('commandSandbox.mode', { globalValue: 'off' });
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

describe('the default is auto, and only a choice someone made is explicit', () => {
  const bare = { ...host, bubblewrap: false };
  const bind = (probeHost: CommandSandboxHost, warn = vi.fn(), tryIt = works) => {
    const sandbox = new VscodeCommandSandbox(() => probeHost, undefined, warn, undefined, tryIt);
    return { binding: sandbox.bind('/nonexistent-root'), warn, sandbox };
  };

  it('sandboxes on Linux with bubblewrap when nothing is set, with the network off', () => {
    inspected.clear();
    inspected.set('commandSandbox.mode', { defaultValue: 'auto' });
    const { binding } = bind(host);
    expect(binding.plan.settings).toMatchObject({ mode: 'auto', explicit: false });
    expect(binding.plan.settings.allowNetwork).toBe(false);
    expect(binding.plan.decision).toEqual({ mechanism: 'bubblewrap' });
  });

  it('is auto even when VS Code reports no default at all', () => {
    inspected.clear();
    expect(settingsRead()).toMatchObject({ mode: 'auto', explicit: false });
  });

  it('runs unsandboxed without the loud warning when the mode is only the default', () => {
    inspected.clear();
    inspected.set('commandSandbox.mode', { defaultValue: 'auto' });
    const { binding, warn } = bind(bare);
    expect(binding.plan.decision).toEqual({ mechanism: 'none', reason: 'unavailable' });
    expect(warn).not.toHaveBeenCalled();
  });

  it('warns when the person chose auto and nothing is there', () => {
    inspected.clear();
    inspected.set('commandSandbox.mode', { globalValue: 'auto', defaultValue: 'auto' });
    expect(bind(bare).warn).toHaveBeenCalledTimes(1);
  });

  it('respects an explicit off', () => {
    inspected.clear();
    inspected.set('commandSandbox.mode', { globalValue: 'off', defaultValue: 'auto' });
    const { binding, warn } = bind(host);
    expect(binding.plan.decision).toEqual({ mechanism: 'none', reason: 'disabled' });
    expect(warn).not.toHaveBeenCalled();
  });

  it('lets a policy value win over the user value and the default', () => {
    inspected.clear();
    inspected.set('commandSandbox.mode', {
      policyValue: 'off',
      globalValue: 'auto',
      defaultValue: 'auto',
    });
    expect(bind(host).binding.plan.decision).toEqual({ mechanism: 'none', reason: 'disabled' });
  });

  it('never reads a workspace value, so a repository cannot turn the sandbox off', () => {
    inspected.clear();
    inspected.set('commandSandbox.mode', { workspaceValue: 'off', defaultValue: 'auto' });
    expect(bind(host).binding.plan.decision).toEqual({ mechanism: 'bubblewrap' });
  });

  it('keeps a named mechanism required even when the trial would fail', async () => {
    inspected.clear();
    inspected.set('commandSandbox.mode', { globalValue: 'seatbelt' });
    const trial = vi.fn(() => Promise.resolve(false));
    const { binding, sandbox } = bind(host, vi.fn(), trial);
    await Promise.resolve();
    expect(trial).not.toHaveBeenCalled();
    expect(binding.plan.decision).toEqual({ mechanism: 'none', reason: 'required-unavailable' });
    expect(sandbox.bind('/nonexistent-root').plan.decision.mechanism).toBe('none');
  });

  it('treats an installed but broken sandbox as missing under auto, after one trial', async () => {
    inspected.clear();
    inspected.set('commandSandbox.mode', { defaultValue: 'auto' });
    const trial = vi.fn(() => Promise.resolve(false));
    const { binding, sandbox, warn } = bind(host, vi.fn(), trial);
    expect(binding.plan.decision).toEqual({ mechanism: 'bubblewrap' });
    await vi.waitFor(() => {
      expect(sandbox.bind('/nonexistent-root').plan.decision).toEqual({
        mechanism: 'none',
        reason: 'unavailable',
      });
    });
    expect(trial).toHaveBeenCalledTimes(1);
    expect(warn).not.toHaveBeenCalled();
  });

  it('keeps a working sandbox after the trial passes', async () => {
    inspected.clear();
    inspected.set('commandSandbox.mode', { defaultValue: 'auto' });
    const trial = vi.fn(() => Promise.resolve(true));
    const { sandbox } = bind(host, vi.fn(), trial);
    await vi.waitFor(() => {
      expect(trial).toHaveBeenCalledTimes(1);
    });
    expect(sandbox.bind('/nonexistent-root').plan.decision).toEqual({ mechanism: 'bubblewrap' });
  });

  it('passes the blocked callback on so the person is asked', () => {
    inspected.clear();
    const asked = vi.fn();
    const sandbox = new VscodeCommandSandbox(() => host, undefined, undefined, asked, works);
    sandbox.bind('/nonexistent-root').onBlocked?.('network');
    expect(asked).toHaveBeenCalledWith('network');
  });
});
