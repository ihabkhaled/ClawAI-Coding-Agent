import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

import { desktopRunArguments } from '../../src/core/desktop-container';
import { openDesktopDriver } from '../../src/infrastructure/desktop-driver-channel';

import type { ContainerOwnershipReceipt } from '../../src/core/container-operation';
import type { DesktopDriverChannel } from '../../src/infrastructure/desktop-driver-channel';

/** Shared by the two desktop live tests: images, containers and waiting, all on the real engine. */
export const BASE_IMAGE = 'clawai-desktop-t16:local';
export const APP_IMAGE = 'clawai-desktop-t16-app:local';
export const ROOT = join(import.meta.dirname, '..', '..');
export const available = spawnSync('docker', ['info'], { timeout: 30_000 }).status === 0;
export const SKIP_REASON =
  'docker info failed: Docker is not running, so there is no container to test';

export const docker = (arguments_: string[], timeout = 120_000) =>
  spawnSync('docker', arguments_, {
    encoding: 'utf8',
    timeout,
    env: { ...process.env, MSYS_NO_PATHCONV: '1' },
  });
export const out = (arguments_: string[]): string => docker(arguments_).stdout.trim();
export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export interface Node {
  readonly role: string;
  readonly name: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly secure: boolean;
}
export interface Target {
  readonly windowId: string;
  readonly role: string;
  readonly name: string;
  readonly secure: boolean;
  readonly editable: boolean;
}
export interface Listed {
  readonly id: string;
  readonly title: string;
  readonly app: string;
}

export const centre = (n: Node) => ({
  x: n.x + Math.floor(n.w / 2),
  y: n.y + Math.floor(n.h / 2),
});

const names: string[] = [];
let imageId = '';

/** Builds both images (cached after the first time) and remembers the app image's content id. */
export function buildImages(): void {
  for (const [tag, folder] of [
    [BASE_IMAGE, 'resources/desktop'],
    [APP_IMAGE, 'resources/desktop/test-app'],
  ] as const) {
    const build = docker(['build', '--tag', tag, join(ROOT, folder)], 900_000);
    if (build.status !== 0) throw new Error(`docker build ${tag} failed: ${build.stderr}`);
  }
  imageId = out(['image', 'inspect', APP_IMAGE, '--format', '{{.Id}}']);
}

/** Starts one hardened container by image id, named clawai-t16-*. */
export function start(label: string): { name: string; id: string } {
  const name = `clawai-t16-${label}-${String(process.pid)}`;
  names.push(name);
  const run = docker(desktopRunArguments(name, { 'clawai.t16': 'true' }, imageId));
  if (run.status !== 0) throw new Error(`docker run failed: ${run.stderr}`);
  return { name, id: run.stdout.trim() };
}

export function removeStarted(): void {
  for (const each of names) docker(['rm', '-f', each]);
}

export const channelOf = (id: string): DesktopDriverChannel =>
  openDesktopDriver({ resourceId: id } as unknown as ContainerOwnershipReceipt, ROOT);

export const gone = (name: string): boolean =>
  out(['ps', '-a', '-q', '--filter', `name=^${name}$`]) === '';

export async function until<T>(read: () => Promise<T | undefined>, seconds = 30): Promise<T> {
  for (let index = 0; index < seconds * 2; index += 1) {
    const value = await read().catch(() => undefined);
    if (value !== undefined) return value;
    await sleep(500);
  }
  throw new Error('timed out');
}

/** The message of the error a call ends in, or NOT_REFUSED. */
export async function refused(call: Promise<unknown>): Promise<string> {
  try {
    await call;
  } catch (error) {
    return error instanceof Error ? error.message : 'unknown';
  }
  return 'NOT_REFUSED';
}

/** The value, or a failure that says it was not there. */
export function must<T>(value: T | undefined): T {
  if (value === undefined) throw new Error('expected a value, found none');
  return value;
}
