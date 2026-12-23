import path from 'node:path';

import * as vscode from 'vscode';

import { excludeGlob } from '../../core/exclude-glob';
import { CONFLICT_IGNORE_FILE } from '../../core/merge-conflict.constants';
import { isPathInside } from '../../core/path-inside';
import { advertisedWorkspaceRootKey } from '../../core/workspace-scope';
import { openGitRepositories } from '../../infrastructure/vscode-git-repositories';
import { registerCommitMessageCommand } from '../commit-message-command';

import type { FeatureHost, RegisterFeature } from '../feature-host.types';

/** The workspace folders this repository holds or lies in; none means it is not ours to read. */
function foldersOf(repositoryPath: string): [vscode.WorkspaceFolder, ...vscode.WorkspaceFolder[]] {
  const [first, ...others] = (vscode.workspace.workspaceFolders ?? []).filter(
    ({ uri }) =>
      uri.scheme === 'file' &&
      (isPathInside(uri.fsPath, repositoryPath) || isPathInside(repositoryPath, uri.fsPath)),
  );
  if (first === undefined) {
    throw new Error(vscode.l10n.t('This repository is not part of the open workspace folders.'));
  }
  return [first, ...others];
}

/** The lines of `.clawai/ignore`. One that exists but cannot be read stops the command. */
async function ignoredPatterns(
  host: FeatureHost,
  folder: vscode.WorkspaceFolder,
  signal: AbortSignal,
): Promise<string[]> {
  const file = await host.studio.files.snapshot(
    {
      kind: 'update',
      rootKey: advertisedWorkspaceRootKey(folder.index),
      path: CONFLICT_IGNORE_FILE,
      content: '',
      beforeHash: null,
    },
    signal,
  );
  if (file.kind !== 'missing' && file.text === undefined) {
    throw new Error(vscode.l10n.t('The .clawai/ignore file could not be read.'));
  }
  return (file.text ?? '')
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('#'));
}

/** Git names files from the repository, the patterns are written from the folder: both are tried. */
async function exclusions(
  host: FeatureHost,
  repositoryPath: string,
  signal: AbortSignal,
): Promise<(file: string) => boolean> {
  const everywhere = host.configuration.read().exclude;
  const rules = await Promise.all(
    foldersOf(repositoryPath).map(async (folder) => ({
      root: folder.uri.fsPath,
      patterns: [...everywhere, ...(await ignoredPatterns(host, folder, signal))].map(excludeGlob),
    })),
  );
  return (file) =>
    rules.some(({ root, patterns }) => {
      const fromFolder = path.relative(root, path.join(repositoryPath, file)).replaceAll('\\', '/');
      return patterns.some((pattern) => pattern.test(file) || pattern.test(fromFolder));
    });
}

export const registerCommitMessage: RegisterFeature = (host) => [
  registerCommitMessageCommand({
    repositories: openGitRepositories,
    readChange: (repositoryPath, scope, signal) => {
      const [folder] = foldersOf(repositoryPath);
      return host.studio.git.readCommitChange(
        advertisedWorkspaceRootKey(folder.index),
        repositoryPath,
        scope,
        signal,
      );
    },
    exclusions: (repositoryPath, signal) => exclusions(host, repositoryPath, signal),
    ask: (prompt, signal) =>
      host.models.ask({ title: vscode.l10n.t('Writing a commit message'), prompt }, signal),
  }),
];
