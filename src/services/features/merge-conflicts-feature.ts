import * as vscode from 'vscode';

import { parseConflictedPaths } from '../../core/merge-conflict-paths';
import { buildConflictPrompt, parseConflictAnswer } from '../../core/merge-conflict-prompt';
import {
  ALLOWED_MERGE_CONFLICT_GIT_OPERATIONS,
  CONFLICT_IGNORE_FILE,
  MAX_CONFLICT_FILE_SIZE_BYTES,
} from '../../core/merge-conflict.constants';
import { workspaceFolderKey } from '../../core/workspace-scope';
import { MergeConflictService } from '../merge-conflict-service';
import { registerMergeConflictCommand } from '../register-merge-conflict-command';

import type { FeatureHost, RegisterFeature } from '../feature-host.types';
import type { FileSnapshot } from '../file-transaction-service';
import type {
  MergeConflictFilePort,
  MergeConflictFileRead,
  MergeConflictGitPort,
  MergeConflictResolverPort,
} from '../merge-conflict-service.types';

function gitPort(host: FeatureHost): MergeConflictGitPort {
  return {
    listConflictedFiles: async (rootKey, signal) => {
      const [operation] = ALLOWED_MERGE_CONFLICT_GIT_OPERATIONS;
      const receipt = await host.studio.git.execute({ rootKey, operation }, signal);
      return parseConflictedPaths(receipt.output);
    },
  };
}

/** A read through the workspace-guarded adapter; the operation only names the target. */
function snapshot(
  host: FeatureHost,
  rootKey: string,
  path: string,
  signal?: AbortSignal,
): Promise<FileSnapshot> {
  return host.studio.files.snapshot(
    { kind: 'update', rootKey, path, content: '', beforeHash: null },
    signal,
  );
}

async function readConflictedFile(
  host: FeatureHost,
  rootKey: string,
  path: string,
  signal?: AbortSignal,
): Promise<MergeConflictFileRead> {
  try {
    const uri = await host.studio.files.uriFor(rootKey, path, 'read');
    const { size } = await vscode.workspace.fs.stat(uri);
    if (size > MAX_CONFLICT_FILE_SIZE_BYTES) return { ok: false, reason: 'too-large' };
    const file = await snapshot(host, rootKey, path, signal);
    if (file.kind !== 'file') return { ok: false, reason: 'unreadable' };
    if (file.text === undefined) return { ok: false, reason: 'binary' };
    return { ok: true, content: file.text };
  } catch (error: unknown) {
    signal?.throwIfAborted();
    // One missing or refused file must not end the review of the others.
    host.logger.warn('A conflicted file could not be read', error);
    return { ok: false, reason: 'unreadable' };
  }
}

function filePort(host: FeatureHost): MergeConflictFilePort {
  return {
    excludedPatterns: async (rootKey, signal) => {
      // An ignore file that exists but cannot be read stops the review.
      const ignore = await snapshot(host, rootKey, CONFLICT_IGNORE_FILE, signal);
      if (ignore.kind !== 'missing' && ignore.text === undefined) {
        throw new Error(vscode.l10n.t('The .clawai/ignore file could not be read.'));
      }
      const own = (ignore.text ?? '')
        .split(/\r?\n/u)
        .map((line) => line.trim())
        .filter((line) => line.length > 0 && !line.startsWith('#'));
      return [...host.configuration.read().exclude, ...own];
    },
    readWorkingTreeFile: (rootKey, filePath, signal) =>
      readConflictedFile(host, rootKey, filePath, signal),
  };
}

function resolverPort(host: FeatureHost): MergeConflictResolverPort {
  return {
    propose: async (hunk, signal) => {
      const answer = await host.models.ask(
        { title: vscode.l10n.t('Resolve merge conflicts'), prompt: buildConflictPrompt(hunk) },
        signal,
      );
      return parseConflictAnswer(answer, hunk);
    },
  };
}

export const registerMergeConflicts: RegisterFeature = (host) => [
  registerMergeConflictCommand({
    rootKey: () => workspaceFolderKey(host.workspaceScope.selectedFolder().uri.toString()),
    service: new MergeConflictService(gitPort(host), filePort(host), resolverPort(host)),
    safeEdit: host.safeEdits,
  }),
];
