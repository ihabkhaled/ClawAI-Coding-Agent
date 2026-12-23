import * as vscode from 'vscode';

import { importLines } from '../core/diagrams/diagram-prompt';
import {
  DIAGRAM_FOLDER_MAX_CANDIDATES,
  DIAGRAM_FOLDER_MAX_FILES,
  DIAGRAM_MAX_FILE_BYTES,
  DIAGRAM_MAX_SUBJECT_CHARACTERS,
} from '../core/diagrams/diagram-prompt.constants';
import { excludeGlob } from '../core/exclude-glob';
import { isSafeRelativeWorkspacePath } from '../core/workspace-path-policy';
import { workspaceFolderKey } from '../core/workspace-scope';
import { WORKSPACE_SCAN_EXCLUDE_GLOB } from '../infrastructure/workspace-scan.constants';

import type { DiagramSubject } from '../core/diagrams/diagram-prompt.types';
import type { ExcludeGlob } from '../core/exclude-glob';
import type { FeatureHost } from './feature-host.types';

const IGNORE_FILE = '.clawai/ignore';

export interface ReadSubject {
  readonly subject: DiagramSubject;
  /** The folder holds more files than were looked at. */
  readonly partial: boolean;
}

/** Text through the workspace-guarded adapter; undefined for a missing, binary or large file. */
async function readText(
  host: FeatureHost,
  rootKey: string,
  path: string,
  signal: AbortSignal,
): Promise<string | undefined> {
  const uri = await host.studio.files.uriFor(rootKey, path, 'read');
  const { size } = await vscode.workspace.fs.stat(uri);
  if (size > DIAGRAM_MAX_FILE_BYTES) return undefined;
  const file = await host.studio.files.snapshot(
    { kind: 'update', rootKey, path, content: '', beforeHash: null },
    signal,
  );
  return file.kind === 'file' ? file.text : undefined;
}

/** The user's exclusions plus `.clawai/ignore`. One that cannot be read stops the drawing. */
async function excludedPaths(
  host: FeatureHost,
  rootKey: string,
  signal: AbortSignal,
): Promise<readonly ExcludeGlob[]> {
  const ignore = await host.studio.files.snapshot(
    { kind: 'update', rootKey, path: IGNORE_FILE, content: '', beforeHash: null },
    signal,
  );
  if (ignore.kind !== 'missing' && ignore.text === undefined) {
    throw new Error(vscode.l10n.t('The .clawai/ignore file could not be read.'));
  }
  const own = (ignore.text ?? '')
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith('#'));
  return [...host.configuration.read().exclude, ...own].map(excludeGlob);
}

function mayRead(path: string, excluded: readonly ExcludeGlob[]): boolean {
  return isSafeRelativeWorkspacePath(path) && !excluded.some((pattern) => pattern.test(path));
}

async function folderFiles(
  host: FeatureHost,
  rootKey: string,
  paths: readonly string[],
  signal: AbortSignal,
): Promise<DiagramSubject['files']> {
  const files: { path: string; text: string }[] = [];
  let used = 0;
  for (const path of paths) {
    signal.throwIfAborted();
    let text: string | undefined;
    try {
      text = await readText(host, rootKey, path, signal);
    } catch (error: unknown) {
      signal.throwIfAborted();
      // One file that cannot be read must not end the drawing of the others.
      host.logger.warn('A file could not be read for a diagram', error);
    }
    if (text === undefined) continue;
    const kept = importLines(text);
    used += path.length + kept.length;
    if (used > DIAGRAM_MAX_SUBJECT_CHARACTERS) break;
    files.push({ path, text: kept });
  }
  return files;
}

async function readFolder(
  host: FeatureHost,
  uri: vscode.Uri,
  path: string,
  rootKey: string,
  signal: AbortSignal,
): Promise<ReadSubject> {
  const excluded = await excludedPaths(host, rootKey, signal);
  const found = await vscode.workspace.findFiles(
    new vscode.RelativePattern(uri, '**/*'),
    WORKSPACE_SCAN_EXCLUDE_GLOB,
    DIAGRAM_FOLDER_MAX_CANDIDATES,
  );
  const allowed = found
    .map((file) => host.workspaceScope.relativePath(file))
    .filter((file) => mayRead(file, excluded))
    .sort();
  const files = await folderFiles(
    host,
    rootKey,
    allowed.slice(0, DIAGRAM_FOLDER_MAX_FILES),
    signal,
  );
  return {
    subject: { path: path === '' ? '.' : path, kind: 'folder', files },
    partial:
      allowed.length > DIAGRAM_FOLDER_MAX_FILES || found.length >= DIAGRAM_FOLDER_MAX_CANDIDATES,
  };
}

async function readOneFile(
  host: FeatureHost,
  path: string,
  rootKey: string,
  signal: AbortSignal,
): Promise<ReadSubject> {
  const excluded = await excludedPaths(host, rootKey, signal);
  const text = mayRead(path, excluded) ? await readText(host, rootKey, path, signal) : '';
  if (text === undefined || text.length > DIAGRAM_MAX_SUBJECT_CHARACTERS) {
    throw new Error(vscode.l10n.t('{0} cannot be drawn: it is too large or not text.', path));
  }
  return {
    subject: { path, kind: 'file', files: text.trim() === '' ? [] : [{ path, text }] },
    partial: false,
  };
}

/**
 * What the model is shown of a file or folder in the selected workspace folder. A folder gives
 * file names and import lines only. Excluded, ignored and secret-looking paths are left out.
 */
export async function readDiagramSubject(
  host: FeatureHost,
  uri: vscode.Uri,
  signal: AbortSignal,
): Promise<ReadSubject> {
  const path = host.workspaceScope.relativePath(uri);
  const rootKey = workspaceFolderKey(host.workspaceScope.selectedFolder().uri.toString());
  const { type } = await vscode.workspace.fs.stat(uri);
  return (type & vscode.FileType.Directory) === 0
    ? readOneFile(host, path, rootKey, signal)
    : readFolder(host, uri, path, rootKey, signal);
}
