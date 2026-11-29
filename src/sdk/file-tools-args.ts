import path from 'node:path';

import { wildcardMatcher } from '../core/wildcard-matcher';

import { fileGlobAtoms } from './file-tools-glob';
import { assertGlobCost } from './file-tools-pattern';
import { FILE_PATTERN_MAX_CHARS } from './file-tools.constants';

import type { WildcardMatcher } from '../core/wildcard-matcher.types';
import type { FileToolArguments } from './file-tools.types';

/**
 * Refuses a call that named no file.
 *
 * A missing `path` used to fall back to `.`, which resolves to the workspace
 * directory itself, so a write failed with EISDIR — a message about
 * directories that says nothing about the actual mistake. Naming the missing
 * argument lets the model correct itself on the next turn.
 */
export function requirePath(operation: string, args: FileToolArguments): string {
  const value = args.path;
  if (typeof value === 'string' && value.trim().length > 0) return value;
  const provided = Object.keys(args).join(', ');
  throw new Error(
    `workspace.file ${operation} requires a "path" argument. Received: ${provided.length > 0 ? provided : 'nothing'}.`,
  );
}

/** A required non-empty string argument, named in the error when it is not one. */
export function requireText(operation: string, args: FileToolArguments, name: string): string {
  const value = args[name];
  if (typeof value === 'string' && value.length > 0) return value;
  throw new Error(`workspace.file ${operation} requires a non-empty "${name}" argument.`);
}

/** An optional string argument; a present value of another type is an error. */
export function optionalText(
  operation: string,
  args: FileToolArguments,
  name: string,
): string | undefined {
  const value = args[name];
  if (value === undefined) return undefined;
  if (typeof value === 'string') return value;
  throw new Error(`workspace.file ${operation}: "${name}" must be a string.`);
}

/** An optional integer within `[min, max]`; anything else is an error naming the argument. */
export function optionalInteger(
  operation: string,
  args: FileToolArguments,
  name: string,
  min: number,
  max: number,
): number | undefined {
  const value = args[name];
  if (value === undefined) return undefined;
  const number = typeof value === 'string' && /^-?\d{1,15}$/u.test(value) ? Number(value) : value;
  if (typeof number === 'number' && Number.isInteger(number) && number >= min && number <= max) {
    return number;
  }
  throw new Error(
    `workspace.file ${operation}: "${name}" must be an integer from ${String(min)} to ${String(max)}.`,
  );
}

/** An optional boolean; a present value of another type is an error. */
export function optionalFlag(
  operation: string,
  args: FileToolArguments,
  name: string,
): boolean | undefined {
  const value = args[name];
  if (value === undefined) return undefined;
  if (typeof value === 'boolean') return value;
  throw new Error(`workspace.file ${operation}: "${name}" must be true or false.`);
}

/** A path relative to the workspace, with forward slashes whatever the platform. */
export function workspaceRelative(root: string, absolute: string): string {
  const relative = path.relative(root, absolute);
  return relative === '' ? '.' : relative.split(path.sep).join('/');
}

/**
 * Compiles a glob to a matcher: `*` within a segment, `**` across segments,
 * `?` one character, `{a,b}` alternatives. Every other character means itself.
 *
 * A pattern with no `/` matches the file name at any depth, so `*.ts` finds
 * every TypeScript file rather than only those at the top.
 */
export function compileGlob(operation: string, argument: string, pattern: string): WildcardMatcher {
  if (pattern.length === 0 || pattern.length > FILE_PATTERN_MAX_CHARS) {
    throw new Error(
      `workspace.file ${operation}: "${argument}" must be 1 to ${String(FILE_PATTERN_MAX_CHARS)} characters.`,
    );
  }
  const normalized = pattern.replaceAll('\\', '/');
  assertGlobCost(operation, argument, normalized);
  return wildcardMatcher(fileGlobAtoms(normalized), false);
}
