import * as vscode from 'vscode';

import { PrivateListError } from '../core/private-files';
import { SHIPPED_NAME_ONLY_EXCLUDES } from '../core/private-files.constants';
import {
  diskListSource,
  withShippedSecretStores,
  workspacePrivateGuard,
} from '../sdk/private-files-workspace';

import type { PrivateFileGuard } from '../core/private-files.types';

function strings(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
}

/** The `clawAI.exclude` entries in force, and whether the person wrote them or the extension shipped them. */
export interface ExcludeChoice {
  /** The person's own list, or the shipped one. */
  readonly own: string[];
  /** What a repository adds; it can name more files, never fewer. */
  readonly repository: string[];
  /** True while the person has set no list of their own: the shipped default is in force. */
  readonly shipped: boolean;
}

/**
 * The files the user keeps from the agent through `clawAI.exclude`: their own
 * list (or the shipped one), plus whatever a repository adds. A repository can
 * name more files, never fewer, so only its additions are taken.
 */
export function userExcludeChoice(): ExcludeChoice {
  const inspected = vscode.workspace.getConfiguration('clawAI').inspect<unknown>('exclude');
  const written = inspected?.globalValue;
  const own = strings(written ?? inspected?.defaultValue);
  return {
    own,
    repository: [
      ...strings(inspected?.workspaceValue),
      ...strings(inspected?.workspaceFolderValue),
    ],
    shipped: written === undefined,
  };
}

export function userExcludeSetting(): string[] {
  const choice = userExcludeChoice();
  return [...new Set([...choice.own, ...choice.repository])];
}

function assertLocalDisk(root: vscode.Uri): void {
  if (root.scheme !== 'file') {
    throw new PrivateListError(
      'the private-file lists',
      'this folder is not on a local disk, so they cannot be read',
    );
  }
}

/** What asks: a file tool the agent called, or context it gathers on its own. */
export type PrivateGuardUse = 'context' | 'tool';

/**
 * The guard of one workspace folder, made fresh for each tool call so a list
 * the user has just changed is honoured at once. A folder that is not on a
 * local disk cannot be checked, so it is refused rather than left open.
 *
 * For `'context'` (indexes, suggestions, a code map) the shipped default keeps its
 * name-only entries, as it always did. For `'tool'` (read, search, list, change) it
 * refuses the files that store a secret by their name, and not every source file
 * with `secret` or `credential` in its name: the agent must be able to work on a
 * secret scanner. A list the person wrote is taken exactly as written, either way.
 */
export function editorPrivateGuard(
  root: vscode.Uri,
  use: PrivateGuardUse = 'context',
): PrivateFileGuard {
  assertLocalDisk(root);
  const choice = userExcludeChoice();
  if (use === 'context' || !choice.shipped) {
    return workspacePrivateGuard(root.fsPath, userExcludeSetting());
  }
  const shipped = choice.own.filter((entry) => !SHIPPED_NAME_ONLY_EXCLUDES.has(entry));
  return workspacePrivateGuard(
    root.fsPath,
    [...new Set([...shipped, ...choice.repository])],
    withShippedSecretStores(diskListSource(root.fsPath)),
  );
}

/**
 * Whether a file's text must stay off the panel. Asked in every open folder, so
 * a path without a folder is hidden if any of them keeps it private; lists that
 * cannot be read hide it too.
 */
export function hiddenFromDiffs(path: string): boolean {
  return (vscode.workspace.workspaceFolders ?? []).some((folder) => {
    try {
      return editorPrivateGuard(folder.uri, 'tool').exclusionOf(path) !== undefined;
    } catch {
      return true;
    }
  });
}
