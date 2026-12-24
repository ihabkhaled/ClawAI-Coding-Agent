import { readFileSync } from 'node:fs';
import path from 'node:path';

import { stripJsonComments } from './headless-settings-json';

/** The longest settings file read; a larger one is refused rather than skipped. */
const SETTINGS_MAX_BYTES = 1_048_576;

/** The setting that names private files, as the editor spells it. */
const EXCLUDE_SETTING = 'clawAI.exclude';

/** The settings file of a workspace, as the editor's `.vscode` folder holds it. */
const SETTINGS_FILE = path.join('.vscode', 'settings.json');

type Read = { readonly globs: readonly string[] } | { readonly problem: string };

function isAbsent(error: unknown): boolean {
  return (
    error instanceof Error &&
    'code' in error &&
    (error.code === 'ENOENT' || error.code === 'ENOTDIR')
  );
}

function globsOf(value: unknown): Read {
  if (value === undefined) return { globs: [] };
  if (!Array.isArray(value) || !value.every((item) => typeof item === 'string')) {
    return { problem: `${EXCLUDE_SETTING} in ${SETTINGS_FILE} must be a list of strings.` };
  }
  const globs = value.map((item: string) => item.trim()).filter((item) => item.length > 0);
  return { globs };
}

/**
 * The `clawAI.exclude` globs a workspace's `.vscode/settings.json` names. No file
 * names none; a file that exists but cannot be read as settings is a problem, since
 * going on would show the agent files the person meant to keep private. The text of
 * the file is never quoted, because a settings file can hold a secret.
 */
export function workspaceExcludeSetting(workspace: string): Read {
  let raw: Buffer;
  try {
    raw = readFileSync(path.join(workspace, SETTINGS_FILE));
  } catch (error: unknown) {
    return isAbsent(error)
      ? { globs: [] }
      : {
          problem: `${SETTINGS_FILE} exists but cannot be read, so ${EXCLUDE_SETTING} is unknown.`,
        };
  }
  if (raw.byteLength > SETTINGS_MAX_BYTES) {
    return { problem: `${SETTINGS_FILE} is larger than ${String(SETTINGS_MAX_BYTES)} bytes.` };
  }
  const text = stripJsonComments(raw.toString('utf8')).trim();
  if (text.length === 0) return { globs: [] };
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return {
      problem: `${SETTINGS_FILE} is not valid JSON (comments and trailing commas are fine).`,
    };
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return { problem: `${SETTINGS_FILE} must hold a JSON object.` };
  }
  return globsOf((parsed as Record<string, unknown>)[EXCLUDE_SETTING]);
}

/**
 * The workspace setting and `--private-exclude`, once each, in that order; a string
 * names the problem with the settings file. The list can only add private files to
 * the built-in ones, so a repository's own file may be trusted with it.
 */
export function privateExcludeFor(
  workspace: string,
  flagGlobs: readonly string[] | undefined,
): readonly string[] | undefined | string {
  const setting = workspaceExcludeSetting(workspace);
  if ('problem' in setting) return setting.problem;
  const merged = [...new Set([...setting.globs, ...(flagGlobs ?? [])])];
  return merged.length === 0 ? undefined : merged;
}
