import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { beforeEach, describe, expect, it, vi } from 'vitest';

const runner = vi.hoisted(() => ({ runCommandSpec: vi.fn() }));
vi.mock('../../src/infrastructure/bounded-command-runner', () => runner);

import {
  DESKTOP_HARDENING_ARGUMENTS,
  desktopContainerIssue,
  desktopImageNameSchema,
  desktopRunArguments,
} from '../../src/core/desktop-container';
import { ContainerEngineService } from '../../src/services/container-engine-service';

import type { VscodeFileTransactionAdapter } from '../../src/infrastructure/vscode-file-transaction-adapter';

const IMAGE_ID = `sha256:${'a'.repeat(64)}`;
const CONTAINER_ID = 'b'.repeat(64);
const HOST_CONFIG = {
  Privileged: false,
  NetworkMode: 'none',
  ReadonlyRootfs: true,
  PublishAllPorts: false,
  AutoRemove: true,
  IpcMode: 'private',
  PidMode: '',
  UTSMode: '',
  PidsLimit: 256,
  Memory: 2_147_483_648,
  CapDrop: ['ALL'],
  CapAdd: null,
  Binds: null,
  VolumesFrom: null,
  Devices: [],
  PortBindings: {},
  SecurityOpt: ['no-new-privileges'],
};

function inspected(change: Record<string, unknown> = {}, user = '10001:10001'): string {
  return `${JSON.stringify(user)} ${JSON.stringify({ ...HOST_CONFIG, ...change })}\n`;
}

const PINNED = `ghcr.io/example/clawai-desktop@sha256:${'a'.repeat(64)}`;

describe('the isolation of the desktop container (cases 45 to 47, 50)', () => {
  it('asks for every hardening flag, with no way to pass another', () => {
    const args = desktopRunArguments('clawai-desktop-x', { owner: 'me' }, IMAGE_ID);
    for (const flag of [
      '--rm',
      '--pull=never',
      '--network=none',
      '--user=10001:10001',
      '--read-only',
      '--cap-drop=ALL',
      '--security-opt=no-new-privileges',
      '--pids-limit=256',
      '--memory=2g',
      '--memory-swap=2g',
      '--log-driver=none',
    ])
      expect(args).toContain(flag);
    const text = args.join(' ');
    expect(text).not.toMatch(
      /--privileged|--volume|--mount|--publish|--device|--cap-add|docker\.sock/u,
    );
    expect(text).not.toMatch(/(?:^| )-[vpP](?: |$)|=host/u);
    expect(args.slice(-4)).toEqual([IMAGE_ID, '-I', '/opt/clawai/desktop_driver.py', 'serve']);
    expect(args.indexOf(IMAGE_ID)).toBeGreaterThan(
      args.indexOf(DESKTOP_HARDENING_ARGUMENTS[0] ?? ''),
    );
  });

  it('case 49: runs an image by content id only', () => {
    expect(() => desktopRunArguments('x', {}, 'clawai-desktop:local')).toThrow();
  });

  it('refuses an image name the engine could read as an option', () => {
    expect(desktopImageNameSchema.safeParse('clawai-desktop:local').success).toBe(true);
    expect(desktopImageNameSchema.safeParse('--privileged').success).toBe(false);
    expect(desktopImageNameSchema.safeParse('a b').success).toBe(false);
  });

  it('accepts a container the engine started as asked', () => {
    expect(desktopContainerIssue(inspected())).toBeUndefined();
  });

  it.each<[string, unknown]>([
    ['Privileged', true],
    ['NetworkMode', 'bridge'],
    ['NetworkMode', 'host'],
    ['Binds', ['/var/run/docker.sock:/var/run/docker.sock']],
    ['Mounts', [{ Type: 'bind' }]],
    ['CapAdd', ['SYS_ADMIN']],
    ['CapDrop', null],
    ['ReadonlyRootfs', false],
    ['PidMode', 'host'],
    ['IpcMode', 'host'],
    ['Devices', [{ PathOnHost: '/dev/dri' }]],
    ['PortBindings', { '80/tcp': [] }],
    ['PidsLimit', 0],
    ['Memory', 0],
    ['SecurityOpt', ['no-new-privileges', 'seccomp=unconfined']],
    ['SecurityOpt', []],
  ])('refuses a container whose %s is %j', (key, value) => {
    expect(desktopContainerIssue(inspected({ [key]: value }))).toBe(key);
  });

  it('refuses another user and an unreadable answer', () => {
    expect(desktopContainerIssue(inspected({}, 'root'))).toBe('User');
    expect(desktopContainerIssue('"10001:10001" {')).toBe('unreadable');
    expect(desktopContainerIssue('')).toBe('User');
  });
});

describe('the lifecycle on the container engine service', () => {
  const calls: string[][] = [];
  let hostConfig = inspected();

  beforeEach(() => {
    calls.length = 0;
    hostConfig = inspected();
    runner.runCommandSpec.mockReset();
    runner.runCommandSpec.mockImplementation(async (spec: { arguments: string[] }) => {
      calls.push(spec.arguments);
      return { exitCode: 0, stderr: '', stdout: answer(spec.arguments) };
    });
  });

  function answer(args: string[]): string {
    if (args[0] === 'image') return `${IMAGE_ID}\n`;
    if (args[0] === 'run') return `${CONTAINER_ID}\n`;
    if (args[0] !== 'inspect') return '';
    return args[2]?.includes('HostConfig') === true
      ? hostConfig
      : JSON.stringify({
          'com.clawai.owner': 'user-1',
          'com.clawai.run': 'session-1',
          'com.clawai.workspace': 'workspace-1',
        });
  }

  const service = (run = 'session-1'): ContainerEngineService =>
    new ContainerEngineService(
      Object.create(null) as VscodeFileTransactionAdapter,
      () => 'user-1',
      () => run,
      () => 'workspace-1',
    );

  it('starts, proves and removes one owned container', async () => {
    await expect(service().localImageId('clawai-desktop:local', '.')).resolves.toBe(IMAGE_ID);
    const receipt = await service().runDesktop('clawai-desktop-1', IMAGE_ID, '.');
    expect(receipt).toMatchObject({ resourceId: CONTAINER_ID, runId: 'session-1' });
    await service().removeDesktop(receipt, '.');
    expect(calls.at(-1)).toEqual(['rm', '--force', CONTAINER_ID]);
    await expect(service('another').removeDesktop(receipt, '.')).rejects.toThrow('stale');
  });

  it('downloads the published image only when this machine does not have it', async () => {
    await expect(service().publishedImageId(PINNED, '.')).resolves.toBe(IMAGE_ID);
    expect(calls.map((args) => args[0])).toEqual(['image']);
    calls.length = 0;
    runner.runCommandSpec.mockResolvedValueOnce({
      exitCode: 1,
      stderr: 'No such image',
      stdout: '',
    });
    await expect(service().publishedImageId(PINNED, '.')).resolves.toBe(IMAGE_ID);
    expect(calls).toContainEqual(['pull', '--quiet', PINNED]);
  });

  it('never downloads an image that is not pinned by digest', async () => {
    await expect(service().publishedImageId('clawai-desktop:latest', '.')).rejects.toThrow(
      'digest',
    );
    expect(calls).toEqual([]);
  });

  it('counts a container that is already gone as removed, and fails on any other error', async () => {
    const receipt = await service().runDesktop('clawai-desktop-1', IMAGE_ID, '.');
    runner.runCommandSpec.mockResolvedValueOnce({
      exitCode: 1,
      stderr: 'Error response from daemon: No such container: x',
      stdout: '',
    });
    await expect(service().removeDesktop(receipt, '.')).resolves.toBeUndefined();
    runner.runCommandSpec.mockResolvedValueOnce({
      exitCode: 1,
      stderr: 'removal of container x is already in progress',
      stdout: '',
    });
    await expect(service().removeDesktop(receipt, '.')).resolves.toBeUndefined();
    runner.runCommandSpec.mockResolvedValueOnce({
      exitCode: 1,
      stderr: 'permission denied',
      stdout: '',
    });
    await expect(service().removeDesktop(receipt, '.')).rejects.toThrow('permission denied');
  });

  it('case 47: removes a container that came up with other settings, and fails', async () => {
    hostConfig = inspected({ Privileged: true });
    await expect(service().runDesktop('clawai-desktop-1', IMAGE_ID, '.')).rejects.toThrow(
      'Privileged',
    );
    expect(calls.at(-1)).toEqual(['rm', '--force', CONTAINER_ID]);
  });
});

describe('what ships in the image, and what the extension can do to the host', () => {
  const dockerfile = readFileSync('resources/desktop/Dockerfile', 'utf8');
  const driver = readFileSync('resources/desktop/desktop_driver.py', 'utf8');

  it('pins the base image, drops root and set-user-id programs', () => {
    expect(dockerfile).toMatch(/^FROM debian:bookworm-slim@sha256:[a-f0-9]{64}$/mu);
    expect(dockerfile).toContain('USER 10001:10001');
    expect(dockerfile).toContain('chmod a-s');
    expect(dockerfile).not.toMatch(/\b(?:curl|wget|ADD|xterm|sudo)\b/u);
  });

  it('loads the shared rules and never opens a network socket or a shell', () => {
    expect(driver).toContain('desktop-rules.json');
    expect(driver).not.toMatch(/AF_INET|shell=True|os\.system|urllib|http\.client/u);
  });

  it('has no code that captures or drives the user screen', () => {
    const files = (folder: string): string[] =>
      readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
        const path = join(folder, entry.name);
        if (entry.isDirectory()) return files(path);
        return entry.name.endsWith('.ts') ? [path] : [];
      });
    const host =
      /robotjs|nut-?js|\bSendInput\b|desktopCapturer|getDisplayMedia|xdotool|CGEvent|AXUIElement|screenshot-desktop|uinput/u;
    const offenders = files('src').filter((path) => host.test(readFileSync(path, 'utf8')));
    expect(offenders).toEqual([]);
  });
});
