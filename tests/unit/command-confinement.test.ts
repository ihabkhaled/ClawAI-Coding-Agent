import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const spawnFromPath = vi.hoisted(() => vi.fn((..._launch: unknown[]) => ({ started: true })));
vi.mock('../../src/infrastructure/spawn-from-path', async (original) => ({
  ...(await original<object>()),
  spawnFromPath,
}));

import { childConfig } from '../../src/sdk/agent-team-child';
import { createCommandSandbox } from '../../src/sdk/command-confinement';
import { CommandEgressGate } from '../../src/sdk/command-egress-gate';
import { launchCommand } from '../../src/sdk/command-tool-spawn';
import { shellLaunch } from '../../src/sdk/shell-tool-run';

import type { CommandSandboxHost } from '../../src/core/command-sandbox.types';
import type { AgentCommandSandbox } from '../../src/sdk/command-confinement.types';
import type { CommandRuntime } from '../../src/sdk/command-tool.types';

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
const seatbelt = host({ platform: 'darwin', sandboxExec: true });

let root = '';
beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'claw-confine-'));
  spawnFromPath.mockClear();
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

function runtime(sandbox: AgentCommandSandbox, exists = true): CommandRuntime {
  const confine = sandbox.bind(root);
  return {
    platform: 'linux',
    environment: { PATH: '/usr/bin' },
    exists: () => exists,
    ...(confine === undefined ? {} : { confine }),
  };
}

const request = (executable: string, args: readonly string[]) => ({
  executable,
  arguments: args,
  cwd: root,
  timeoutMs: 1_000,
  maxOutputChars: 1_000,
  background: false,
});

/** The program and arguments the last launch really started. */
function started(): { readonly file: unknown; readonly args: string } {
  const [file, args] = spawnFromPath.mock.calls.at(-1) ?? [];
  return { file, args: JSON.stringify(args) };
}

describe('createCommandSandbox', () => {
  it('reports none for auto on a machine with nothing, and confines nothing', async () => {
    const sandbox = await createCommandSandbox({ mode: 'auto' }, () => host());
    expect(sandbox.report.sandbox).toBe('none');
    expect(sandbox.report.detail).toContain('your own permissions');
    expect(sandbox.bind(root)).toBeUndefined();
  });

  it('throws when a named mechanism is missing, rather than running without it', async () => {
    await expect(createCommandSandbox({ mode: 'bubblewrap' }, () => host())).rejects.toThrow(
      'SANDBOX_UNAVAILABLE',
    );
  });

  it('rejects rules that could never apply or cannot be read', async () => {
    const probe = () => seatbelt;
    await expect(
      createCommandSandbox({ mode: 'auto', deniedHosts: ['a.example'] }, probe),
    ).rejects.toThrow(RangeError);
    await expect(
      createCommandSandbox({ mode: 'auto', allowNetwork: true, allowedHosts: ['a b'] }, probe),
    ).rejects.toThrow(RangeError);
  });

  it('has the domain proxy listening before the first command', async () => {
    const gate = new CommandEgressGate();
    const sandbox = await createCommandSandbox(
      { mode: 'auto', allowNetwork: true, allowedHosts: ['a.example'] },
      () => seatbelt,
      gate,
    );
    launchCommand(request('npm', ['test']), runtime(sandbox));
    expect(started().args).toMatch(/network-outbound \(remote ip \\+"localhost:\d+/u);
    expect(sandbox.report.network).toBe('listed-hosts');
    await sandbox.close();
  });
});

describe('launchCommand under a sandbox', () => {
  it('starts the helper around the program found on this machine', async () => {
    const sandbox = await createCommandSandbox({ mode: 'auto' }, () => host({ bubblewrap: true }));
    launchCommand(request('npm', ['test']), runtime(sandbox));
    expect(started().file).toBe('bwrap');
    expect(started().args).toContain('--unshare-all');
    expect(started().args).not.toContain('--share-net');
  });

  it('hardens git before wrapping it, and still refuses a dangerous git flag', async () => {
    const sandbox = await createCommandSandbox({ mode: 'auto' }, () => host({ bubblewrap: true }));
    expect(() =>
      launchCommand(request('git', ['-c', 'core.fsmonitor=x', 'status']), runtime(sandbox)),
    ).toThrow('refused');
    expect(spawnFromPath).not.toHaveBeenCalled();
  });

  it('refuses a program that is missing here, except in a container that may have it', async () => {
    const native = await createCommandSandbox({ mode: 'auto' }, () => host({ bubblewrap: true }));
    expect(() => launchCommand(request('cargo', []), runtime(native, false))).toThrow('not found');
    const docker = await createCommandSandbox({ mode: 'docker', dockerImage: 'rust:1' }, () =>
      host({ docker: true, platform: process.platform }),
    );
    launchCommand(request('cargo', ['build']), runtime(docker, false));
    expect(started().file).toBe('docker');
    expect(started().args).toContain('"rust:1","cargo","build"');
  });

  it('never puts a routine secret on the docker command line', async () => {
    const docker = await createCommandSandbox({ mode: 'docker', dockerImage: 'node:22' }, () =>
      host({ docker: true, platform: process.platform }),
    );
    launchCommand(request('node', []), {
      ...runtime(docker),
      secrets: { DEPLOY_NAME: 'value-to-hide' },
    });
    expect(started().args).not.toContain('value-to-hide');
  });
});

describe('scripts and sub-agents', () => {
  it('refuses a PowerShell script in a Linux container', async () => {
    const docker = await createCommandSandbox({ mode: 'docker', dockerImage: 'node:22' }, () =>
      host({ docker: true, platform: process.platform }),
    );
    expect(() =>
      shellLaunch(
        { kind: 'powershell', file: 'pwsh', argumentsFor: (s) => [s], verbatim: false },
        { script: 'dir', shell: undefined, cwd: root, timeoutMs: 1 },
        runtime(docker),
      ),
    ).toThrow('bash or sh');
  });

  it('gives a child the sandbox of its parent', async () => {
    const sandbox = await createCommandSandbox({ mode: 'auto' }, () => host({ bubblewrap: true }));
    const child = childConfig({
      parent: {
        auth: { token: 'x' },
        workspaceRoot: root,
        permissions: { allow: ['command'], sandbox },
      },
      link: {} as never,
      grant: {
        granted: ['command'],
        notGranted: [],
        writeScope: undefined,
        writeDeny: undefined,
        parentGlobs: [],
        writes: true,
        httpAllowHosts: [],
        browserAllowHosts: [],
        shell: false,
      },
      request: {} as never,
      root,
      token: undefined,
    });
    expect(child.permissions?.sandbox).toBe(sandbox);
  });
});
