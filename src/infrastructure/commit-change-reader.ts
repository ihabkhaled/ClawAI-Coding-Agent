import {
  COMMITLINT_FILES,
  COMMITLINT_PACKAGE_FILE,
  COMMIT_MAX_SUBJECTS,
} from '../core/commit-message.constants';

import type { CommandResult } from '../core/command-spec';
import type { CommitChange, CommitChangeScope } from '../core/commit-message.types';

type RunGit = (arguments_: string[]) => Promise<CommandResult>;

/** Names as they are, so a file with an accent in its name can be matched and read. */
const PLAIN_NAMES: readonly string[] = ['-c', 'core.quotepath=false'];

function succeeded(result: CommandResult): boolean {
  return result.exitCode === 0 && !result.cancelled && !result.timedOut;
}

async function required(git: RunGit, arguments_: string[]): Promise<CommandResult> {
  const result = await git(arguments_);
  if (!succeeded(result))
    throw new Error(result.stderr.trim() || `Git exited with ${String(result.exitCode)}`);
  return result;
}

/** Style is a help, not a need: a repository with no commit yet simply has none. */
async function optional(git: RunGit, arguments_: string[]): Promise<string> {
  const result = await git(arguments_);
  return succeeded(result) ? result.stdout : '';
}

/** The `commitlint` block of a package file; the rest of it says nothing about messages. */
function packageRules(text: string): string | undefined {
  try {
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed !== 'object' || parsed === null) return undefined;
    if (!('commitlint' in parsed)) return undefined;
    return JSON.stringify(parsed.commitlint, null, 1);
  } catch {
    return undefined;
  }
}

/**
 * The commitlint configuration as Git has it in the index, as text. A blob is
 * read instead of the file, so a link in the repository leads nowhere and a
 * configuration written in JavaScript is never loaded.
 */
async function commitRules(git: RunGit): Promise<string | undefined> {
  const wanted = [...COMMITLINT_FILES, COMMITLINT_PACKAGE_FILE];
  const listing = await optional(git, [
    'ls-files',
    '-z',
    '--',
    ...wanted.map((name) => `:(top,literal)${name}`),
  ]);
  const present = new Set(listing.split('\0'));
  const name = wanted.find((candidate) => present.has(candidate));
  if (name === undefined) return undefined;
  const text = await optional(git, ['cat-file', 'blob', `:${name}`]);
  const rules = name === COMMITLINT_PACKAGE_FILE ? packageRules(text) : text;
  return rules === undefined || rules.trim().length === 0 ? undefined : rules;
}

/**
 * Everything a commit message is written from, in read-only Git calls.
 *
 * The prefixes are fixed because a user's `diff.noprefix` or
 * `diff.mnemonicPrefix` would make every file name unreadable to the filter
 * that keeps credential files out.
 */
export async function readCommitChange(
  git: RunGit,
  scope: CommitChangeScope,
): Promise<CommitChange> {
  const [diff, status, subjects, rules] = await Promise.all([
    required(git, [
      ...PLAIN_NAMES,
      'diff',
      ...(scope === 'staged' ? ['--cached'] : []),
      '--no-color',
      '--submodule=short',
      '--src-prefix=a/',
      '--dst-prefix=b/',
    ]),
    scope === 'staged'
      ? undefined
      : required(git, [...PLAIN_NAMES, 'status', '--porcelain=v2', '--untracked-files=all']),
    optional(git, [
      'log',
      '--no-merges',
      '--no-show-signature',
      `--max-count=${String(COMMIT_MAX_SUBJECTS)}`,
      '--format=%s',
    ]),
    commitRules(git),
  ]);
  return {
    diff: diff.stdout,
    status: status?.stdout ?? '',
    truncated: diff.truncated || status?.truncated === true,
    subjects: subjects.split(/\r?\n/u).filter((subject) => subject.trim().length > 0),
    ...(rules === undefined ? {} : { rules }),
  };
}
