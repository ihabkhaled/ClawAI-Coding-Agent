import {
  lstatSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';

import { containedPath } from '../core/workspace-containment';

import { optionalFlag, optionalInteger, requirePath, requireText } from './file-tools-args';
import { readWithDocuments } from './file-tools-document';
import { listFiles, statFileTool } from './file-tools-read';
import { globFiles, searchFiles } from './file-tools-search';
import { FILE_UPDATE_MAX_BYTES, FILE_UPDATE_MAX_EDITS } from './file-tools.constants';

import type { PdfTextPort } from '../backend/pdf-text-client';
import type { ToolLimitValues } from '../core/tool-limits.types';
import type { FileToolArguments } from './file-tools.types';

export { requirePath } from './file-tools-args';

/**
 * Runs one `workspace.file` operation inside `workspace`.
 *
 * Every path is resolved with `containedPath`, so traversal and symbolic
 * links are refused before anything is touched, and every result is bounded.
 */
export function runFileTool(
  operation: string,
  args: FileToolArguments,
  workspace: string,
  signal?: AbortSignal,
  documents?: PdfTextPort,
  limits?: ToolLimitValues,
): unknown {
  const root = realpathSync(workspace);
  switch (operation) {
    case 'read':
      return readWithDocuments(args, workspace, documents, signal, limits);
    case 'list':
      return listFiles(args, workspace, root, limits);
    case 'glob':
      return globFiles(args, workspace, root, signal, limits);
    case 'search':
      return searchFiles(args, workspace, root, signal, limits);
    case 'stat':
      return statFileTool(args, workspace);
    case 'create':
      return createFile(args, workspace);
    case 'update':
      return updateFile(args, workspace);
    case 'delete':
      return deleteFile(args, workspace, root);
    case 'rename':
      return renameFile(args, workspace, root);
    default:
      throw new Error(`Unsupported operation ${operation}`);
  }
}

function createFile(args: FileToolArguments, workspace: string): unknown {
  const relative = requirePath('create', args);
  const target = containedPath(workspace, relative);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, typeof args.content === 'string' ? args.content : '', 'utf8');
  return { written: relative };
}

/** Occurrences of `needle` in `haystack`, not overlapping. */
function countOccurrences(haystack: string, needle: string): number {
  let count = 0;
  let from = haystack.indexOf(needle);
  while (from !== -1) {
    count += 1;
    from = haystack.indexOf(needle, from + needle.length);
  }
  return count;
}

/** A file that is entirely CRLF: every line feed is preceded by a carriage return. */
function isPureCrlf(text: string): boolean {
  const feeds = countOccurrences(text, '\n');
  return feeds > 0 && countOccurrences(text, '\r\n') === feeds;
}

function existingFile(operation: string, relative: string, target: string): number {
  const stats = lstatSync(target, { throwIfNoEntry: false });
  if (stats === undefined) {
    throw new Error(`workspace.file ${operation}: "path" ${relative} does not exist.`);
  }
  if (!stats.isFile()) {
    throw new Error(`workspace.file ${operation}: "path" ${relative} is not a file.`);
  }
  return stats.size;
}

/** One `oldText` -> `newText` pair of `update`, validated. */
interface FileUpdateEdit {
  readonly oldText: string;
  readonly newText: string;
  readonly expectedCount: number | undefined;
  readonly replaceAll: boolean;
}

/** The single-pair legacy shape: `{path, oldText, newText, expectedCount?, replaceAll?}`. */
function singleEdit(args: FileToolArguments): FileUpdateEdit {
  const oldText = requireText('update', args, 'oldText');
  const newText =
    typeof args.newText === 'string' ? args.newText : requireText('update', args, 'newText');
  return {
    oldText,
    newText,
    expectedCount: optionalInteger('update', args, 'expectedCount', 1, 1_000_000),
    replaceAll: optionalFlag('update', args, 'replaceAll') === true,
  };
}

/** One entry of the `edits` array, with the same fields as the single-pair shape. */
function editAt(args: FileToolArguments, index: number): FileUpdateEdit {
  const label = `edits[${String(index)}]`;
  if (typeof args.oldText !== 'string' || args.oldText.length === 0) {
    throw new Error(`workspace.file update: "${label}.oldText" must be a non-empty string.`);
  }
  if (typeof args.newText !== 'string') {
    throw new Error(`workspace.file update: "${label}.newText" must be a string.`);
  }
  if (args.expectedCount !== undefined && typeof args.expectedCount !== 'number') {
    throw new Error(`workspace.file update: "${label}.expectedCount" must be an integer.`);
  }
  if (args.replaceAll !== undefined && typeof args.replaceAll !== 'boolean') {
    throw new Error(`workspace.file update: "${label}.replaceAll" must be true or false.`);
  }
  return {
    oldText: args.oldText,
    newText: args.newText,
    expectedCount: optionalInteger('update', args, 'expectedCount', 1, 1_000_000),
    replaceAll: optionalFlag('update', args, 'replaceAll') === true,
  };
}

/**
 * The edits one `update` call makes: the `edits` batch when given, otherwise
 * the single legacy pair. The two shapes are never mixed, so a call cannot be
 * read two different ways.
 */
function editsFrom(args: FileToolArguments): readonly FileUpdateEdit[] {
  if (args.edits === undefined) return [singleEdit(args)];
  if (args.oldText !== undefined || args.newText !== undefined) {
    throw new Error('workspace.file update: send either "edits" or "oldText"/"newText", not both.');
  }
  if (!Array.isArray(args.edits) || args.edits.length === 0) {
    throw new Error('workspace.file update: "edits" must be a non-empty array.');
  }
  if (args.edits.length > FILE_UPDATE_MAX_EDITS) {
    throw new Error(
      `workspace.file update: "edits" holds at most ${String(FILE_UPDATE_MAX_EDITS)} pairs.`,
    );
  }
  return args.edits.map((entry, index) => {
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
      throw new Error(`workspace.file update: "edits[${String(index)}]" must be an object.`);
    }
    return editAt(entry as FileToolArguments, index);
  });
}

/**
 * Exact-text replacement that fails loudly instead of guessing.
 *
 * A file that uses CRLF throughout is edited as LF and written back as CRLF,
 * so the model can send `oldText` with plain newlines and the file's line
 * endings survive. Zero matches and an unexpected count are both errors that
 * say what to change, because a silent no-op is how an agent believes it edited.
 *
 * `edits` applies every pair against one read of the file: each pair matches
 * against the text the pair before it produced, and the file is written only
 * once every pair has matched, so a failure partway through leaves the file
 * exactly as it was.
 */
function updateFile(args: FileToolArguments, workspace: string): unknown {
  const relative = requirePath('update', args);
  const target = containedPath(workspace, relative);
  if (existingFile('update', relative, target) > FILE_UPDATE_MAX_BYTES) {
    throw new Error(`workspace.file update: ${relative} is too large to edit with update.`);
  }
  const edits = editsFrom(args);
  const raw = readFileSync(target, 'utf8');
  const crlf = isPureCrlf(raw);
  const lf = (value: string): string => (crlf ? value.replaceAll('\r\n', '\n') : value);
  let source = lf(raw);
  let replacements = 0;
  edits.forEach((edit, index) => {
    const needle = lf(edit.oldText);
    const found = countOccurrences(source, needle);
    assertCount(relative, found, edit.expectedCount, edit.replaceAll, index, edits.length);
    const replacement = lf(edit.newText);
    source = edit.replaceAll
      ? source.replaceAll(needle, () => replacement)
      : source.replace(needle, () => replacement);
    replacements += edit.replaceAll ? found : 1;
  });
  writeFileSync(target, crlf ? source.replaceAll('\n', '\r\n') : source, 'utf8');
  return edits.length > 1
    ? { path: relative, replacements, edits: edits.length }
    : { path: relative, replacements };
}

function assertCount(
  relative: string,
  found: number,
  expected: number | undefined,
  all: boolean,
  index: number,
  total: number,
): void {
  const where = total > 1 ? ` ("edits[${String(index)}].oldText")` : '';
  if (found === 0) {
    throw new Error(
      `workspace.file update: "oldText"${where} was not found in ${relative}. Read the file again and copy the exact text, including whitespace.`,
    );
  }
  const wanted = expected ?? (all ? found : 1);
  if (found !== wanted) {
    throw new Error(
      `workspace.file update: "oldText"${where} matches ${String(found)} times in ${relative} but ${String(wanted)} ${wanted === 1 ? 'was' : 'were'} expected. Add surrounding lines to make it unique, or set "replaceAll" or "expectedCount".`,
    );
  }
}

function deleteFile(args: FileToolArguments, workspace: string, root: string): unknown {
  const relative = requirePath('delete', args);
  const target = containedPath(workspace, relative);
  if (target === root)
    throw new Error('workspace.file delete: the workspace root cannot be deleted.');
  existingFile('delete', relative, target);
  unlinkSync(target);
  return { deleted: relative };
}

function renameFile(args: FileToolArguments, workspace: string, root: string): unknown {
  const relative = requirePath('rename', args);
  const destination = requireText('rename', args, 'to');
  const source = containedPath(workspace, relative);
  const target = containedPath(workspace, destination);
  if (source === root || target === root) {
    throw new Error('workspace.file rename: the workspace root cannot be renamed.');
  }
  if (lstatSync(source, { throwIfNoEntry: false }) === undefined) {
    throw new Error(`workspace.file rename: "path" ${relative} does not exist.`);
  }
  if (lstatSync(target, { throwIfNoEntry: false }) !== undefined) {
    throw new Error(`workspace.file rename: "to" ${destination} already exists.`);
  }
  mkdirSync(path.dirname(target), { recursive: true });
  renameSync(source, target);
  return { renamed: relative, to: destination };
}
