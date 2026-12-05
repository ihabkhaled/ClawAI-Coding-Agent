import { readFileSync, statSync } from 'node:fs';
import { readFile, realpath, stat } from 'node:fs/promises';
import path from 'node:path';

import { isPathInside } from '../core/path-inside';
import { parseSshInventory } from '../core/ssh-read-inventory';
import { SSH_INVENTORY_SEGMENTS, SSH_MAX_INVENTORY_BYTES } from '../core/ssh-read.constants';

import type { SshInventory } from '../core/ssh-read.types';

async function canonical(target: string): Promise<string> {
  try {
    return await realpath(target);
  } catch {
    return path.resolve(target);
  }
}

/**
 * The real path of a file the user owns. Refused when it, or what it links to,
 * lies in a workspace: a repository must not be able to name hosts or keys.
 */
export async function userOwnedFile(
  file: string,
  workspaceRoots: readonly string[],
  label: string,
): Promise<string> {
  let resolved: string;
  try {
    resolved = await realpath(file);
    if (!(await stat(resolved)).isFile()) throw new Error('not a file');
  } catch {
    throw new Error(`The ${label} was not found.`);
  }
  for (const root of workspaceRoots) {
    const folder = await canonical(root);
    if (isPathInside(folder, resolved) || isPathInside(path.resolve(root), path.resolve(file))) {
      throw new Error(`The ${label} is inside a workspace folder, so it is not trusted.`);
    }
  }
  return resolved;
}

/** Reads the inventory from the user's home folder, and from nowhere else. */
export async function loadSshInventory(
  homeDirectory: string,
  workspaceRoots: readonly string[],
): Promise<SshInventory> {
  const file = path.join(homeDirectory, ...SSH_INVENTORY_SEGMENTS);
  try {
    await stat(file);
  } catch {
    return { enabled: false, hosts: [] };
  }
  const resolved = await userOwnedFile(file, workspaceRoots, 'SSH host inventory');
  if ((await stat(resolved)).size > SSH_MAX_INVENTORY_BYTES) {
    throw new Error('The SSH host inventory is too large.');
  }
  return parseSshInventory(await readFile(resolved, 'utf8'));
}

/**
 * Whether to offer the tool at all. Only an offer: every call reads the file
 * again through `loadSshInventory`, which also refuses one inside a workspace.
 */
export function sshReadSwitchedOn(homeDirectory: string): boolean {
  const file = path.join(homeDirectory, ...SSH_INVENTORY_SEGMENTS);
  try {
    if (statSync(file).size > SSH_MAX_INVENTORY_BYTES) return false;
    return parseSshInventory(readFileSync(file, 'utf8')).enabled;
  } catch {
    return false;
  }
}
