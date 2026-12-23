import { isPackageManifest, isProtectedPath, pathSpellings } from './protected-paths';
import {
  FILE_WRITING_PROGRAMS,
  PROTECTED_COMMAND_MAX_RESOLVED,
  PROTECTED_CONFIG_COMMANDS,
  READ_ONLY_GIT_SUBCOMMANDS,
  READ_ONLY_PROGRAMS,
} from './protected-paths.constants';

import type { ProtectedCommand, ProtectedPathPorts } from './protected-paths.types';

const WORD_BREAKS = /[\s"'`=,;()<>|&{}[\]]+/u;
const SHELL_SYNTAX = /[;|&<>$`\r\n]/u;
/** What a shell removes from a word before using it: `.vs""code` is `.vscode`. */
const QUOTING = /["'`^]/gu;
const PROGRAM_SUFFIX = /\.(?:exe|cmd|bat|com|ps1)$/u;
const FLAG_PREFIX = /^-{1,2}[a-z]?/iu;

/** `C:\tools\NPM.CMD` as `npm`. */
function programName(word: string): string {
  const base = word.replaceAll('\\', '/').split('/').at(-1) ?? word;
  return base.toLowerCase().replace(PROGRAM_SUFFIX, '');
}

/**
 * Whether the command is a plain read: a known program by its bare name (a
 * `./cat` is whatever the repository says it is), no redirect, no output file.
 */
function onlyReads({ program, words }: ProtectedCommand): boolean {
  if (program === undefined || /[\\/]/u.test(program)) return false;
  if (words.some((word) => SHELL_SYNTAX.test(word) || word.startsWith('--output'))) return false;
  const name = programName(program);
  return name === 'git'
    ? READ_ONLY_GIT_SUBCOMMANDS.has(words[0] ?? '')
    : READ_ONLY_PROGRAMS.has(name);
}

/** The path-like pieces of the words, with and without a glued flag (`-o.vscode/x`) and quoting. */
function piecesOf(words: readonly string[]): readonly string[] {
  const pieces = words.flatMap((word) => [
    ...word.split(WORD_BREAKS),
    ...word.replaceAll(QUOTING, '').split(WORD_BREAKS),
  ]);
  return pieces
    .flatMap((piece) => [piece, piece.replace(FLAG_PREFIX, '')])
    .filter((piece) => piece !== '');
}

/** Whether `names` contains `wanted` in order, other words allowed in between. */
function containsInOrder(names: readonly string[], wanted: readonly string[]): boolean {
  let next = 0;
  for (const name of names) {
    if (name === wanted[next]) next += 1;
    if (next === wanted.length) return true;
  }
  return false;
}

/**
 * What a command would write that is protected, as far as its words show.
 *
 * Any program that names a protected path counts, unless it is known to only
 * read. A program that decides for itself where to write (a build script, an
 * installer) names nothing and is not seen here.
 */
export function protectedCommandTargets(
  command: ProtectedCommand,
  extra: readonly string[],
  ports: ProtectedPathPorts,
): readonly string[] {
  if (onlyReads(command)) return [];
  const { program, words, cwd, rootKey } = command;
  const pieces = piecesOf(words);
  // In order and with repeats: `set npm config set` must still read as `npm config set`.
  const names = [...(program === undefined ? [] : [program]), ...pieces].map(programName);
  const writesFiles = names.some((name) => FILE_WRITING_PROGRAMS.has(name));
  const unique = [...new Set(pieces)];
  const disk = unique.length > PROTECTED_COMMAND_MAX_RESOLVED ? {} : ports;
  const isHit = (path: string): boolean =>
    pathSpellings(path, rootKey, disk).some(
      (spelling) =>
        isProtectedPath(spelling, extra, 'likely') || (writesFiles && isPackageManifest(spelling)),
    );
  const here = cwd === '' || cwd === '.';
  return [
    ...(!here && isHit(cwd) ? [cwd] : []),
    ...unique.filter((piece) => isHit(piece) || (!here && isHit(`${cwd}/${piece}`))),
    ...PROTECTED_CONFIG_COMMANDS.filter((wanted) => containsInOrder(names, wanted)).map((wanted) =>
      wanted.join(' '),
    ),
  ];
}
