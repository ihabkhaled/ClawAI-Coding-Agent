import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => ({}));

import {
  buildRuntimeCapabilityManifest,
  detectRuntimePrerequisites,
  describeExtensionHost,
  describeRuntimeTarget,
} from '../../src/infrastructure/vscode-runtime-target-adapter';

import type { RuntimeHostProbe } from '../../src/infrastructure/vscode-runtime-target.types';

const localProbe: RuntimeHostProbe = {
  architecture: 'x64',
  extensionKind: 'workspace',
  extensionVersion: '0.40.0',
  platform: 'win32',
  remoteName: undefined,
  shell: 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',
  uiKind: 'desktop',
  vscodeVersion: '1.110.0',
  workspaceFolders: [{ name: 'ClawAI', scheme: 'file', uri: 'file:///D:/Freelance/Claw' }],
  workspaceTrusted: true,
  databaseProfilesConfigured: true,
  prerequisites: {
    browser: true,
    container: true,
    database: true,
    elevation: true,
    git: true,
    process: true,
  },
};

const temporaryDirectories: string[] = [];

afterEach(async () => {
  for (const directory of temporaryDirectories.splice(0)) {
    await rm(directory, { force: true, recursive: true });
  }
});

describe('VS Code runtime target adapter', () => {
  it('does not advertise browser control when only the bundled library exists', async () => {
    const extensionRoot = await mkdtemp(path.join(tmpdir(), 'clawai-browser-probe-'));
    temporaryDirectories.push(extensionRoot);
    await mkdir(path.join(extensionRoot, 'node_modules', 'playwright-core'), { recursive: true });

    expect(detectRuntimePrerequisites(extensionRoot).browser).toBe(false);
  });

  it.each([
    [{}, 'desktop-local', 'local'],
    [{ platform: 'darwin' }, 'desktop-local', 'local'],
    [{ platform: 'linux' }, 'desktop-local', 'local'],
    [{ remoteName: 'wsl', platform: 'linux' }, 'remote-wsl', 'wsl'],
    [{ remoteName: 'ssh-remote', platform: 'linux' }, 'remote-ssh', 'remote-ssh'],
    [{ remoteName: 'dev-container', platform: 'linux' }, 'dev-container', 'dev-container'],
    [{ remoteName: 'codespaces', platform: 'linux', uiKind: 'web' }, 'codespaces', 'codespace'],
    [{ remoteName: undefined, uiKind: 'web' }, 'web-limited', 'unknown'],
    [{ remoteName: 'future-remote' }, 'unknown', 'unknown'],
  ] as const)('maps host facts %o truthfully', (patch, hostKind, targetKind) => {
    const probe = { ...localProbe, ...patch };

    expect(describeExtensionHost(probe).hostKind).toBe(hostKind);
    expect(describeRuntimeTarget(probe).kind).toBe(targetKind);
  });

  it.each([
    ['win32', 'windows'],
    ['darwin', 'macos'],
    ['linux', 'linux'],
    ['aix', 'unknown'],
  ] as const)('maps %s to the %s OS family', (platform, osFamily) => {
    expect(describeRuntimeTarget({ ...localProbe, platform }).osFamily).toBe(osFamily);
  });

  it('maps known architectures and shells without disclosing the shell path', () => {
    const target = describeRuntimeTarget(localProbe);

    expect(target.architecture).toBe('x64');
    expect(target.shells).toEqual(['powershell']);
    expect(target.defaultShell).toBe('powershell');
    expect(JSON.stringify(target)).not.toContain('System32');
    expect(
      describeRuntimeTarget({ ...localProbe, architecture: 'riscv64', shell: 'mystery' }),
    ).toMatchObject({
      architecture: 'unknown',
      shells: [],
      defaultShell: undefined,
    });
  });

  it('reports a trusted local workspace as execution-ready without any internet evidence', () => {
    expect(describeRuntimeTarget(localProbe).online).toBe(true);
    expect(describeRuntimeTarget({ ...localProbe, workspaceTrusted: false }).online).toBe(true);
  });

  it('reports a rootless workspace as not execution-ready', () => {
    expect(describeRuntimeTarget({ ...localProbe, workspaceFolders: [] }).online).toBe(false);
  });

  it('limits untrusted and virtual workspaces to read-only capabilities', () => {
    const untrusted = describeRuntimeTarget({ ...localProbe, workspaceTrusted: false });
    const virtual = describeRuntimeTarget({
      ...localProbe,
      workspaceFolders: [
        { name: 'Virtual', scheme: 'vscode-vfs', uri: 'vscode-vfs://example/project' },
      ],
    });

    expect(untrusted.workspaceRoots[0]?.access).toBe('read');
    expect(untrusted.capabilities).not.toContain('legacy.edit-plan');
    expect(virtual.workspaceRoots[0]?.access).toBe('read');
    expect(virtual.capabilities).not.toContain('legacy.edit-plan');
  });

  it('supports empty and multi-root workspaces without embedding root URIs in identifiers', () => {
    expect(describeRuntimeTarget({ ...localProbe, workspaceFolders: [] }).workspaceRoots).toEqual(
      [],
    );
    const target = describeRuntimeTarget({
      ...localProbe,
      workspaceFolders: [
        { name: 'First', scheme: 'file', uri: 'file:///private/first' },
        { name: 'Second', scheme: 'file', uri: 'file:///private/second' },
      ],
    });

    expect(target.workspaceRoots.map((root) => root.rootKey)).toEqual([
      'workspace-1',
      'workspace-2',
    ]);
    expect(target.id).toBe('target:workspace');
    expect(target.id).not.toContain('private');
  });

  it('builds a strict manifest containing only capabilities the target can support', () => {
    const manifest = buildRuntimeCapabilityManifest(localProbe, {
      generatedAt: '2026-08-02T03:00:00.000Z',
      manifestId: 'manifest:runtime-v2',
    });

    expect(manifest.extension.hostKind).toBe('desktop-local');
    expect(manifest.targets.map((target) => target.id)).toEqual([
      'target:workspace',
      'target:container',
      'target:database',
      // Released: listed with a container engine; the run's tool list still checks every gate.
      'target:desktop-container',
      'target:browser',
    ]);
    expect(manifest.tools.map((tool) => tool.name)).toEqual(
      expect.arrayContaining([
        'legacy.chat',
        'legacy.edit-plan',
        'workspace.files',
        'workspace.command',
        'workspace.process',
        'workspace.git',
        'workspace.quality',
        'workspace.intelligence',
        'knowledge.context',
        'workspace.planning',
        'workspace.diagram',
        'runtime.journal',
        'runtime.evidence',
        'workspace.services',
        'workspace.container',
        'workspace.database',
        'workspace.browser',
      ]),
    );
    expect(JSON.stringify(manifest)).not.toContain('System32');
  });

  it('omits specialized and orchestrator capabilities when prerequisites are unavailable', () => {
    const manifest = buildRuntimeCapabilityManifest(
      {
        ...localProbe,
        prerequisites: {
          browser: false,
          container: false,
          database: false,
          elevation: false,
          git: false,
          process: false,
        },
      },
      { generatedAt: '2026-08-02T03:00:00.000Z', manifestId: 'manifest:degraded' },
    );

    expect(manifest.targets.map(({ id }) => id)).toEqual(['target:workspace']);
    expect(manifest.tools.map(({ name }) => name)).not.toEqual(
      expect.arrayContaining([
        'workspace.git',
        'workspace.process',
        'workspace.container',
        'workspace.database',
        'workspace.browser',
        'runtime.agents',
        'runtime.integration',
        'runtime.flagship',
        'runtime.elevation',
      ]),
    );
  });

  describe('workspace.database is offered only with a saved profile and a client', () => {
    const databaseTools = (probe: RuntimeHostProbe): readonly string[] =>
      buildRuntimeCapabilityManifest(probe, {
        generatedAt: '2026-08-02T03:00:00.000Z',
        manifestId: 'manifest:database',
      })
        .tools.map(({ name }) => name)
        .filter((name) => name === 'workspace.database');

    it('is offered with a profile and a client', () => {
      expect(databaseTools(localProbe)).toEqual(['workspace.database']);
    });

    it('is missing without a saved profile, or when the field is absent', () => {
      expect(databaseTools({ ...localProbe, databaseProfilesConfigured: false })).toEqual([]);
      const { databaseProfilesConfigured, ...absent } = localProbe;
      expect(databaseProfilesConfigured).toBe(true);
      expect(databaseTools(absent)).toEqual([]);
    });

    it('is missing without any client on PATH, even with a profile', () => {
      expect(
        databaseTools({
          ...localProbe,
          prerequisites: { ...localProbe.prerequisites, database: false },
        }),
      ).toEqual([]);
    });

    it('is missing in an untrusted workspace, and does not change the other tools', () => {
      const untrusted = databaseTools({ ...localProbe, workspaceTrusted: false });
      expect(untrusted).toEqual([]);
      const without = buildRuntimeCapabilityManifest(
        { ...localProbe, databaseProfilesConfigured: false },
        { generatedAt: '2026-08-02T03:00:00.000Z', manifestId: 'manifest:other' },
      ).tools.map(({ name }) => name);
      expect(without).toEqual(expect.arrayContaining(['workspace.git', 'workspace.browser']));
    });
  });

  describe('database client detection', () => {
    const originalPath = process.env.PATH;
    afterEach(() => {
      process.env.PATH = originalPath;
    });

    async function pathWith(...programs: string[]): Promise<string> {
      const directory = await mkdtemp(path.join(tmpdir(), 'clawai-db-clients-'));
      temporaryDirectories.push(directory);
      for (const program of programs)
        await writeFile(
          path.join(directory, process.platform === 'win32' ? `${program}.exe` : program),
          '',
        );
      return directory;
    }

    it.each(['psql', 'mariadb', 'redis-cli', 'sqlcmd', 'cockroach', 'cypher-shell', 'sqlplus'])(
      'counts %s',
      async (program) => {
        process.env.PATH = await pathWith(program);
        expect(detectRuntimePrerequisites(tmpdir()).database).toBe(true);
      },
    );

    it('does not count curl alone', async () => {
      process.env.PATH = await pathWith('curl');
      expect(detectRuntimePrerequisites(tmpdir()).database).toBe(false);
    });
  });
});
