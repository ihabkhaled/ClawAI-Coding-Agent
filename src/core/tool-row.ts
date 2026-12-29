import { redactText } from './redaction';
import { commandLine, shorten } from './tool-activity';
import {
  TOOL_ROW_COMMAND_KEYS,
  TOOL_ROW_FALLBACK_KIND,
  TOOL_ROW_KINDS,
  TOOL_ROW_LIST_KEYS,
  TOOL_ROW_NAME_KEYS,
  TOOL_ROW_OTHER_SEPARATOR,
  TOOL_ROW_PATH_KEYS,
  TOOL_ROW_TOOL_KINDS,
} from './tool-row.constants';

import type { ToolKind, ToolRowDescription } from './tool-row.types';

/**
 * What one call is about, in the four facts a timeline row shows.
 *
 * The row replaces a paragraph of prose per call, so it has to be right the
 * first time and never empty: an empty subject on an unknown tool would read
 * as activity while saying nothing, which is the failure the verb-only rows
 * exist to avoid. Arguments are model output, so nothing here trusts their
 * shape and nothing here throws.
 */
export function describeRow(
  toolName: string,
  operation: string,
  args: unknown,
): ToolRowDescription {
  const record = asRecord(args);
  const kind = rowKind(toolName, operation);
  const { subject, title, more } = subjectOf(kind, operation, record, toolName);
  return { kind, subject, title, range: rangeOf(record), more };
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
}

function rowKind(toolName: string, operation: string): ToolKind {
  const byOperation = TOOL_ROW_KINDS[toolName];
  const named = byOperation === undefined ? undefined : byOperation[operation];
  if (named !== undefined) return named;
  return TOOL_ROW_TOOL_KINDS[toolName] ?? TOOL_ROW_FALLBACK_KIND;
}

interface RowSubject {
  readonly subject: string;
  readonly title: string;
  readonly more: number;
}

function subjectOf(
  kind: ToolKind,
  operation: string,
  args: Record<string, unknown>,
  toolName: string,
): RowSubject {
  if (kind === 'run') return commandSubject(args) ?? nameSubject(args);
  if (kind === 'search') return named(searchSubject(args), '');
  if (kind === 'web') {
    const web = webSubject(args);
    return web.length > 0 ? named(web, '') : nameSubject(args);
  }
  const file = fileSubject(args);
  if (kind !== 'other' || file.subject.length > 0) return file;
  const command = commandSubject(args);
  if (command !== undefined) return command;
  const other = nameSubject(args);
  if (other.subject.length > 0) return other;
  return named(`${toolName}${TOOL_ROW_OTHER_SEPARATOR}${operation}`, '');
}

/** A command or script is read from its start, so it is cut at the end. */
function commandSubject(args: Record<string, unknown>): RowSubject | undefined {
  const command = firstString(args, TOOL_ROW_COMMAND_KEYS);
  const line = commandLine(args) ?? commandLine({ executable: command });
  return line === undefined ? undefined : { subject: line, title: line, more: 0 };
}

function nameSubject(args: Record<string, unknown>): RowSubject {
  return named(redactText(firstString(args, TOOL_ROW_NAME_KEYS)), '');
}

/** `title` is the unshortened value; `subject` is what fits on the line. */
function named(value: string, title: string): RowSubject {
  const clean = value.trim();
  return { subject: shorten(clean), title: title.length > 0 ? title : clean, more: 0 };
}

/**
 * A search says what it looked for, and never the secret it looked for by.
 *
 * Quoting is left to the renderer: the words are localised, the quotes are not.
 */
function searchSubject(args: Record<string, unknown>): string {
  return redactText(firstString(args, ['query', 'pattern']));
}

/**
 * A fetch says the host, not the URL: the path is usually a long query string,
 * and the host is the part that identifies who was asked.
 */
function webSubject(args: Record<string, unknown>): string {
  const raw = redactText(firstString(args, ['url', 'query', 'pattern']));
  if (raw.length === 0) return '';
  try {
    const host = new URL(raw).hostname;
    return host.length > 0 ? host : raw;
  } catch {
    return raw;
  }
}

/**
 * A file call says the basename, because the folder is the same all run,
 * and keeps the whole path for the tooltip.
 */
function fileSubject(args: Record<string, unknown>): RowSubject {
  const single = redactText(firstString(args, TOOL_ROW_PATH_KEYS));
  if (single.length > 0) return { subject: shorten(baseName(single)), title: single, more: 0 };
  const list = listSubjects(args).map((entry) => redactText(entry));
  if (list.length === 0) return { subject: '', title: '', more: 0 };
  const [head = '', ...rest] = list;
  return { subject: shorten(baseName(head)), title: head, more: rest.length };
}

/**
 * The subjects of a call that names several.
 *
 * A file transaction keeps them one level down, in `transaction.operations`:
 * the most consequential call of a run would otherwise be its least
 * informative line.
 */
function listSubjects(args: Record<string, unknown>): readonly string[] {
  const nested = subjectsOf(asRecord(args.transaction).operations);
  if (nested.length > 0) return nested;
  for (const key of TOOL_ROW_LIST_KEYS) {
    const subjects = subjectsOf(args[key]);
    if (subjects.length > 0) return subjects;
  }
  return [];
}

function subjectsOf(value: unknown): readonly string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((entry) =>
      typeof entry === 'string' ? entry.trim() : firstString(asRecord(entry), TOOL_ROW_PATH_KEYS),
    )
    .filter((entry) => entry.length > 0);
}

function firstString(args: Record<string, unknown>, keys: readonly string[]): string {
  for (const key of keys) {
    const value = args[key];
    if (typeof value === 'string' && value.trim().length > 0) return value.trim();
  }
  return '';
}

/** A folder keeps its trailing slash: `core/` reads as a folder, `core` does not. */
function baseName(path: string): string {
  const clean = path.trim().replace(/\\/gu, '/');
  if (clean.endsWith('/')) {
    const parent = clean.slice(0, -1);
    const [last = ''] = parent.split('/').slice(-1);
    return `${last}/`;
  }
  const [last = ''] = clean.split('/').slice(-1);
  return last.length > 0 ? last : clean;
}

/** Numbers only: the words around them are localised where the row is shown. */
function rangeOf(args: Record<string, unknown>): string {
  const { startLine, endLine } = args;
  if (typeof startLine !== 'number' || !Number.isFinite(startLine)) return '';
  if (typeof endLine !== 'number' || !Number.isFinite(endLine)) return String(startLine);
  return `${String(startLine)}-${String(endLine)}`;
}
