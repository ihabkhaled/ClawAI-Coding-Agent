import {
  ALWAYS_DESTRUCTIVE_PROGRAMS,
  DATABASE_CLIENTS,
  DESTRUCTIVE_ARGUMENTS,
  DESTRUCTIVE_GIT,
  DESTRUCTIVE_MAX_CHARACTERS,
  DESTRUCTIVE_MAX_DEPTH,
  DESTRUCTIVE_MAX_SUFFIXES,
  DESTRUCTIVE_SQL,
  EVALUATORS,
  INTERPRETER_DELETES,
  INTERPRETERS,
  POSIX_SHELLS,
  POWERSHELLS,
  SHELL_KEYWORDS,
  WINDOWS_RECURSE,
  WRAPPER_PROGRAMS,
} from './destructive-command.constants';

/*
 * Whether a command, as written, deletes or raises rights. Bypass permissions asks about
 * these (owner decision of 30 December 2026).
 *
 * This reads text. It is not a sandbox and not a security boundary: a script file, a
 * package script, a variable, an alias, an encoded string or a program nobody listed can
 * destroy without a word of it showing here. It stops the plain and the careless forms.
 */

const PROGRAM_SUFFIX = /\.(?:exe|cmd|bat|com|ps1)$/u;
const ASSIGNMENT = /^[A-Za-z_]\w*=/u;
const SEPARATORS = new Set([';', '&', '|', '\n', '(', ')', '{', '}']);
const BLANKS = new Set([' ', '\t', '\r', '<', '>']);

interface Lexed {
  readonly commands: string[][];
  /** `$(...)` and backtick text inside double quotes, which a shell runs. */
  readonly nested: string[];
}

function substitutions(quoted: string): readonly string[] {
  return [...quoted.matchAll(/\$\(([^()]*)\)|`([^`]*)`/gu)].map(
    (found) => found[1] ?? found[2] ?? '',
  );
}

/** Splits a script into commands and their words, with quotes removed. */
function lex(script: string): Lexed {
  const commands: string[][] = [[]];
  const nested: string[] = [];
  let word = '';
  let started = false;
  let quote = '';
  let quoted = '';
  const endWord = (): void => {
    if (started) commands.at(-1)?.push(word);
    word = '';
    started = false;
  };
  for (const character of script) {
    if (quote !== '') {
      if (character !== quote) {
        word += character;
        quoted += character;
        continue;
      }
      if (quote === '"') nested.push(...substitutions(quoted));
      quote = '';
      quoted = '';
    } else if (character === '"' || character === "'") {
      quote = character;
      started = true;
    } else if (SEPARATORS.has(character) || character === '`') {
      endWord();
      commands.push([]);
    } else if (BLANKS.has(character)) {
      endWord();
    } else {
      word += character;
      started = true;
    }
  }
  endWord();
  return { commands: commands.filter((words) => words.length > 0), nested };
}

/** `C:\Windows\System32\FORMAT.COM` and `\rm` as the program they name. */
function programNames(word: string): readonly string[] {
  const spellings = [
    word.replaceAll('\\', '/').split('/').at(-1) ?? word,
    word.replaceAll('\\', ''),
  ].map((name) => name.toLowerCase().replace(PROGRAM_SUFFIX, ''));
  return [...new Set(spellings)];
}

/** The git subcommand and what follows it, past `-C dir`, `-c key=value` and other options. */
function gitDestroys(args: readonly string[]): boolean {
  let index = 0;
  while (args[index]?.startsWith('-') === true) {
    index += args[index] === '-C' || args[index] === '-c' ? 2 : 1;
  }
  const rule = DESTRUCTIVE_GIT[args[index]?.toLowerCase() ?? ''];
  if (rule === undefined) return false;
  const rest = args.slice(index + 1);
  // `git branch -D` and `git clean -fdX` are told apart from `-d` by nothing that matters here.
  return rule.test(rest.join(' ').toLowerCase());
}

/** `-c`, `/c`, `-Command`: what a shell was handed to run, or undefined when it reads stdin or a file. */
function shellScript(name: string, args: readonly string[]): string | undefined {
  if (name === 'cmd') {
    const at = args.findIndex((arg) => /^\/[ck]/iu.test(arg));
    return at < 0 ? undefined : [args[at]?.slice(2), ...args.slice(at + 1)].join(' ');
  }
  if (POSIX_SHELLS.has(name)) {
    const at = args.findIndex((arg) => /^-[a-z]*c[a-z]*$/u.test(arg));
    return at < 0 ? undefined : args[at + 1];
  }
  return args.filter((arg) => !arg.startsWith('-') && !arg.startsWith('/')).join(' ');
}

function shellDestroys(name: string, args: readonly string[], depth: number): boolean {
  // An encoded command hides what it runs, so it is asked about.
  if (POWERSHELLS.has(name) && args.some((arg) => /^-e(?:c|n[a-z]*)?$/iu.test(arg))) return true;
  const script = shellScript(name, args);
  return script !== undefined && script !== '' && scriptDestroys(script, depth + 1);
}

function isShell(name: string): boolean {
  return name === 'cmd' || POSIX_SHELLS.has(name) || POWERSHELLS.has(name);
}

function recurses(arg: string): boolean {
  return WINDOWS_RECURSE.test(arg.toLowerCase());
}

function programDestroys(name: string, args: readonly string[], depth: number): boolean {
  const joined = args.join(' ').toLowerCase();
  if (ALWAYS_DESTRUCTIVE_PROGRAMS.has(name) || /^(?:remove-[a-z]|mkfs)/u.test(name)) return true;
  // Without a recursive switch these remove an empty folder only.
  if (name === 'rmdir' || name === 'rd') return args.some(recurses);
  if (name === 'git') return gitDestroys(args);
  if (isShell(name)) return shellDestroys(name, args, depth);
  if (EVALUATORS.has(name)) return evaluatorDestroys(args, depth);
  if (INTERPRETERS.test(name)) return INTERPRETER_DELETES.test(joined);
  if (DATABASE_CLIENTS.has(name)) return sqlDestroys(joined);
  return DESTRUCTIVE_ARGUMENTS[name]?.test(joined) === true;
}

/**
 * `eval "rm x"`, `ssh host "rm x"`, `wsl rm x`: each argument is read as a script, and the
 * words themselves as a command.
 */
function evaluatorDestroys(args: readonly string[], depth: number): boolean {
  return (
    scriptDestroys(args.join(' '), depth + 1) ||
    args
      .slice(0, DESTRUCTIVE_MAX_SUFFIXES)
      .some((arg) => arg.includes(' ') && scriptDestroys(arg, depth + 1)) ||
    tailDestroys(args, depth)
  );
}

/**
 * Whether any word starts a destructive command, for words that only pass a command on.
 * A tail never expands another wrapper or evaluator: its words are later tails, so each
 * word is looked at once and a long chain cannot grow without bound.
 */
function tailDestroys(args: readonly string[], depth: number): boolean {
  return args.slice(0, DESTRUCTIVE_MAX_SUFFIXES).some((word, index) => {
    const rest = args.slice(index + 1);
    return programNames(word).some((name) =>
      EVALUATORS.has(name)
        ? rest.some((arg) => arg.includes(' ') && scriptDestroys(arg, depth + 1))
        : programDestroys(name, rest, depth),
    );
  });
}

/** Where the command proper starts: after `VAR=x` and shell keywords. */
function commandStart(words: readonly string[]): number {
  const at = words.findIndex(
    (word) => !ASSIGNMENT.test(word) && !SHELL_KEYWORDS.has(word.toLowerCase()),
  );
  return at < 0 ? words.length : at;
}

/** Whether one command, already split into words, is destructive. */
function wordsDestroy(words: readonly string[], depth: number): boolean {
  const [first, ...args] = words.slice(commandStart(words));
  if (first === undefined) return false;
  if (depth > DESTRUCTIVE_MAX_DEPTH) return true;
  return programNames(first).some(
    (name) =>
      programDestroys(name, args, depth) ||
      (WRAPPER_PROGRAMS.has(name) && tailDestroys(args, depth)),
  );
}

/** A shell with nothing named to run takes its script from a pipe or a redirect: unreadable. */
function readsStdin(words: readonly string[]): boolean {
  const [first, ...args] = words.slice(commandStart(words));
  if (first === undefined) return false;
  return programNames(first).some(
    (name) => isShell(name) && args.every((arg) => /^-[a-z]*$/iu.test(arg)),
  );
}

/** Without block comments (`drop/**\/table`), found by position so a hostile text stays linear. */
function withoutComments(statement: string): string {
  return statement
    .split('/*')
    .map((part, index) => {
      const end = index === 0 ? -2 : part.indexOf('*/');
      return end === -1 ? part : part.slice(end + 2);
    })
    .join(' ');
}

export function sqlDestroys(statement: string): boolean {
  if (statement.length > DESTRUCTIVE_MAX_CHARACTERS) return true;
  return DESTRUCTIVE_SQL.test(withoutComments(statement));
}

function scriptDestroys(script: string, depth: number): boolean {
  if (depth > DESTRUCTIVE_MAX_DEPTH || script.length > DESTRUCTIVE_MAX_CHARACTERS) return true;
  const { commands, nested } = lex(script);
  const usesDatabase = commands.some((words) =>
    words.some((word) => programNames(word).some((name) => DATABASE_CLIENTS.has(name))),
  );
  return (
    commands.some((words) => wordsDestroy(words, depth)) ||
    (commands.length > 1 && commands.slice(1).some(readsStdin)) ||
    (usesDatabase && sqlDestroys(script)) ||
    nested.some((inner) => scriptDestroys(inner, depth + 1))
  );
}

/** A shell script, or a line typed into a shell. */
export function isDestructiveScript(script: string): boolean {
  const joined = script.replaceAll(/(?:\\|\^|`)\r?\n/gu, '');
  // `r^m` in cmd and `r`m` in PowerShell are `rm`; read once with the escapes and once without.
  return scriptDestroys(joined, 0) || scriptDestroys(joined.replaceAll(/[`^]/gu, ''), 0);
}

/** A program and its arguments as they are passed to it, with no shell in between. */
export function isDestructiveProgram(program: string, args: readonly string[]): boolean {
  return wordsDestroy([program, ...args], 0);
}
