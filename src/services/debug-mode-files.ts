import * as vscode from 'vscode';

import { findProbeLines, removeProbeLines } from '../core/debug-probes';

import {
  DEBUG_REMOVE_FILE_CHARACTERS,
  DEBUG_REMOVE_FILES_PER_PLAN,
  DEBUG_SCAN_CLOCK_MARGIN_MS,
  DEBUG_SCAN_EXCLUDE,
  DEBUG_SCAN_FILE_BYTES,
  DEBUG_SCAN_FILE_LIMIT,
  DEBUG_SCAN_PARALLEL,
} from './debug-mode.constants';

import type { ProbeLine } from '../core/debug-probes.types';
import type { DebugRecord, ProbeFile, ProbeScan } from './debug-mode.types';
import type { FeatureHost } from './feature-host.types';

type FileHost = Pick<FeatureHost, 'logger' | 'safeEdits' | 'studio' | 'workspaceScope'>;

/** `unreadable` is a file that may hold a line and could not be searched. */
type FileResult = ProbeFile | 'clean' | 'unreadable';

interface Candidate {
  readonly uri: vscode.Uri;
  /** Edited by the agent's own tools, so it is searched whatever its age or folder. */
  readonly tracked: boolean;
}

function openDocument(uri: vscode.Uri): vscode.TextDocument | undefined {
  const key = uri.toString();
  return vscode.workspace.textDocuments.find((document) => document.uri.toString() === key);
}

/** The files the agent's tools wrote. A root that is gone has nothing left to clean. */
function trackedFiles({ studio }: FileHost): vscode.Uri[] {
  return studio.transactions.touchedFiles.flatMap(({ path, rootKey }) => {
    try {
      return [vscode.Uri.joinPath(studio.files.workspaceRootUri(rootKey), path)];
    } catch {
      return [];
    }
  });
}

function isMissing(error: unknown): boolean {
  return error instanceof vscode.FileSystemError && error.code === 'FileNotFound';
}

/** What is on disk, or `undefined` when the file is older than the session or far too big. */
async function diskText(
  { tracked, uri }: Candidate,
  { startedAt }: DebugRecord,
): Promise<string | undefined> {
  const { mtime, size } = await vscode.workspace.fs.stat(uri);
  if (!tracked && mtime < startedAt - DEBUG_SCAN_CLOCK_MARGIN_MS) return undefined;
  if (size > DEBUG_SCAN_FILE_BYTES) {
    if (tracked) throw new Error('A file the agent edited is too big to search');
    return undefined;
  }
  return new TextDecoder().decode(await vscode.workspace.fs.readFile(uri));
}

/** Only the selected folder can be edited through the reviewed path, and only so long a file. */
function withinReach(host: FileHost, uri: vscode.Uri, text: string): boolean {
  return text.length <= DEBUG_REMOVE_FILE_CHARACTERS && host.workspaceScope.owns(uri);
}

interface FoundLines {
  readonly text: string | undefined;
  readonly lines: readonly ProbeLine[];
}

/** The buffer's lines first; the disk's when the buffer is clean but may differ from it. */
async function linesOf(
  candidate: Candidate,
  record: DebugRecord,
  document: vscode.TextDocument | undefined,
  buffer: string | undefined,
): Promise<FoundLines | 'clean' | 'unreadable'> {
  const fromBuffer = buffer === undefined ? [] : findProbeLines(buffer, record.tag);
  if (fromBuffer.length > 0 || (document !== undefined && !document.isDirty)) {
    return { text: buffer, lines: fromBuffer };
  }
  try {
    const text = await diskText(candidate, record);
    return { text, lines: findProbeLines(text ?? '', record.tag) };
  } catch (error: unknown) {
    return isMissing(error) ? 'clean' : 'unreadable';
  }
}

/**
 * The marked lines of one file. The open buffer comes first, because that is
 * what an edit changes. A buffer that is clean but not saved still leaves the
 * lines on disk, where the program reads them, so they are reported as well.
 */
async function searchFile(
  host: FileHost,
  candidate: Candidate,
  record: DebugRecord,
): Promise<FileResult> {
  const { uri } = candidate;
  const document = openDocument(uri);
  const buffer = document?.getText();
  const found = await linesOf(candidate, record, document, buffer);
  if (found === 'clean' || found === 'unreadable') return found;
  const { lines, text } = found;
  if (text === undefined || lines.length === 0) return 'clean';
  const unsaved = buffer !== undefined && buffer !== text;
  const reachable = !unsaved && withinReach(host, uri, text);
  return {
    uri: uri.toString(),
    label: vscode.workspace.asRelativePath(uri),
    lines: reachable ? lines : lines.map((line) => ({ ...line, removable: false })),
    ...(unsaved ? { unsaved: true as const } : {}),
  };
}

async function candidates(host: FileHost): Promise<{ list: Candidate[]; complete: boolean }> {
  const found = await vscode.workspace.findFiles(
    '**/*',
    DEBUG_SCAN_EXCLUDE,
    DEBUG_SCAN_FILE_LIMIT + 1,
  );
  const unique = new Map<string, Candidate>();
  for (const uri of trackedFiles(host)) unique.set(uri.toString(), { uri, tracked: true });
  const open = vscode.workspace.textDocuments
    .filter(({ uri }) => vscode.workspace.getWorkspaceFolder(uri) !== undefined)
    .map(({ uri }) => uri);
  for (const uri of [...open, ...found.slice(0, DEBUG_SCAN_FILE_LIMIT)]) {
    if (!unique.has(uri.toString())) unique.set(uri.toString(), { uri, tracked: false });
  }
  return { list: [...unique.values()], complete: found.length <= DEBUG_SCAN_FILE_LIMIT };
}

/**
 * Every temporary line left in the workspace.
 *
 * It looks at files, not at a list of edits: a line written by a shell
 * command, or moved to another file, carries the same tag and is found too.
 */
export async function scanForProbes(host: FileHost, record: DebugRecord): Promise<ProbeScan> {
  const { complete, list } = await candidates(host);
  const results: FileResult[] = [];
  for (let start = 0; start < list.length; start += DEBUG_SCAN_PARALLEL) {
    const batch = list.slice(start, start + DEBUG_SCAN_PARALLEL);
    results.push(
      ...(await Promise.all(batch.map((candidate) => searchFile(host, candidate, record)))),
    );
  }
  return {
    files: results.filter((result): result is ProbeFile => typeof result !== 'string'),
    complete: complete && !results.includes('unreadable'),
  };
}

interface Rewrite {
  readonly document: vscode.TextDocument;
  readonly wasDirty: boolean;
  readonly path: string;
  readonly content: string;
}

/** The file as it is now, not as it was when it was searched. */
async function rewriteOf(
  host: FileHost,
  file: ProbeFile,
  tag: string,
): Promise<Rewrite | undefined> {
  const uri = vscode.Uri.parse(file.uri);
  if (!host.workspaceScope.owns(uri)) return undefined;
  const document = await vscode.workspace.openTextDocument(uri);
  const { content, removed } = removeProbeLines(document.getText(), tag);
  if (removed === 0) return undefined;
  return {
    document,
    wasDirty: document.isDirty,
    path: host.workspaceScope.relativePath(uri),
    content,
  };
}

/** A file the user was editing is left unsaved: saving it would save their work for them. */
async function saveRewritten(rewrites: readonly Rewrite[]): Promise<void> {
  for (const { document, wasDirty } of rewrites) if (!wasDirty) await document.save();
}

/**
 * Deletes the removable lines through `SafeEditService`: the same diff,
 * approval, protected files and undo as any other change.
 */
export async function removeProbes(
  host: FileHost,
  { tag }: DebugRecord,
  files: readonly ProbeFile[],
): Promise<void> {
  const rewrites: Rewrite[] = [];
  for (const file of files) {
    if (!file.lines.some(({ removable }) => removable)) continue;
    const rewrite = await rewriteOf(host, file, tag);
    if (rewrite !== undefined) rewrites.push(rewrite);
  }
  for (let start = 0; start < rewrites.length; start += DEBUG_REMOVE_FILES_PER_PLAN) {
    const batch = rewrites.slice(start, start + DEBUG_REMOVE_FILES_PER_PLAN);
    const { applied } = await host.safeEdits.previewAndApply({
      summary: vscode.l10n.t('Remove temporary debug lines'),
      files: batch.map(({ content, path }) => ({ path, operation: 'update' as const, content })),
    });
    if (!applied) return;
    await saveRewritten(batch);
  }
}
