import type { ToolKind } from './tool-row.types';

/**
 * Which kind each tool and operation is shown as.
 *
 * A table rather than a rule, and that is the opposite choice from
 * `tool-activity.ts`, on purpose: that file describes a call it has never seen,
 * while this one picks a verb, and a verb cannot be guessed. A tool missing
 * here falls to `other` and still appears, so the table can only ever be
 * incomplete, never wrong.
 */
export const TOOL_ROW_KINDS: Readonly<Record<string, Readonly<Record<string, ToolKind>>>> = {
  'workspace.files': {
    read: 'read',
    'binary-metadata': 'read',
    search: 'search',
    glob: 'search',
    list: 'list',
    stat: 'list',
    create: 'create',
    mkdir: 'create',
    artifact: 'create',
    update: 'edit',
    patch: 'edit',
    copy: 'edit',
    delete: 'delete',
    rename: 'rename',
  },
};

/**
 * Tools whose kind does not depend on the operation: running something, going
 * to the web, driving a browser, touching git, delegating to an agent.
 */
export const TOOL_ROW_TOOL_KINDS: Readonly<Record<string, ToolKind>> = {
  'workspace.command': 'run',
  'workspace.process': 'run',
  'runtime.elevation': 'run',
  'workspace.web': 'web',
  'workspace.browser': 'browser',
  'workspace.git': 'git',
  'runtime.agents': 'agent',
};

/** The kind of a call the tables do not name. */
export const TOOL_ROW_FALLBACK_KIND: ToolKind = 'other';

/**
 * Between the tool and the operation when a row has nothing else to say,
 * as in `workspace.git · blame`.
 */
export const TOOL_ROW_OTHER_SEPARATOR = ' · ';

/** Argument names holding the whole subject, most specific first. */
export const TOOL_ROW_PATH_KEYS: readonly string[] = ['path', 'file', 'filePath', 'target'];

/** Argument names holding a list of subjects, when no single one is named. */
export const TOOL_ROW_LIST_KEYS: readonly string[] = ['operations', 'paths', 'files'];

/** Argument names holding what a call is about when it is not a file. */
export const TOOL_ROW_QUERY_KEYS: readonly string[] = ['query', 'pattern', 'url'];

/** Command text, for a call that is not an argv: shown from its start. */
export const TOOL_ROW_COMMAND_KEYS: readonly string[] = ['command', 'script'];

/** What else names a call that has no file, command or query. */
export const TOOL_ROW_NAME_KEYS: readonly string[] = ['url', 'name', 'id'];

/** Operation whose subjects are the quoted thing a search looked for. */
export const TOOL_ROW_SEARCH_OPERATIONS: readonly string[] = ['search', 'glob'];
