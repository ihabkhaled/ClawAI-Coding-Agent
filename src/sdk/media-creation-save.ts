import { mkdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { containedPath } from '../core/workspace-containment';

import { createWriteScope, pathCandidates, pathInScope, scopeRefusal } from './write-scope';

import type { AgentPermissions } from './workspace-toolkit.types';

const LABEL = 'workspace.create-media';

/** Refuses a name that is taken, outside the workspace, or outside the run's write scope. */
export function assertNewMediaPath(
  workspace: string,
  relative: string,
  permissions: AgentPermissions,
): string {
  const scope = createWriteScope(
    { scope: permissions.writeScope, deny: permissions.writeDeny },
    { alwaysGuard: true },
  );
  const allowed = (entry: string): boolean => scope === undefined || pathInScope(scope, entry);
  if (scope !== undefined && !pathCandidates(workspace, relative).every(allowed)) {
    throw new Error(scopeRefusal(LABEL, relative, scope));
  }
  const target = containedPath(workspace, relative);
  if (statSync(target, { throwIfNoEntry: false }) !== undefined) {
    throw new Error(`${relative} already exists. Choose a new name; nothing was saved.`);
  }
  return target;
}

/** Saves new bytes. `wx` refuses a file that appeared after the check. */
export function saveMedia(
  workspace: string,
  relative: string,
  bytes: Uint8Array,
  permissions: AgentPermissions,
): void {
  const target = assertNewMediaPath(workspace, relative, permissions);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, bytes, { flag: 'wx' });
}
