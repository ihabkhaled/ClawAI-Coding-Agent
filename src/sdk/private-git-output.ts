import type { PrivateFileGuard } from '../core/private-files.types';

/** Git operations whose answer prints file content as a patch. */
const PATCH_OPERATIONS: ReadonlySet<string> = new Set(['diff', 'show']);

const HEADER = /^diff --git (.+)$/u;

const LEFT_OUT = '[the changes to a private file are left out]\n';

/** A name git quoted (`"caf\303\251"`), as the file is really called. */
function unquoted(name: string): string {
  if (!name.startsWith('"') || !name.endsWith('"')) return name;
  const bytes: number[] = [];
  const body = name.slice(1, -1);
  for (let index = 0; index < body.length; index += 1) {
    const octal = /^[0-7]{3}/u.exec(body.slice(index + 1, index + 4))?.[0];
    if (body.charAt(index) === '\\' && octal !== undefined) {
      bytes.push(Number.parseInt(octal, 8));
      index += 3;
    } else {
      bytes.push(
        ...Buffer.from(body.charAt(index) === '\\' ? body.charAt(++index) : body.charAt(index)),
      );
    }
  }
  return Buffer.from(bytes).toString('utf8');
}

/** Every file name a `diff --git a/x b/y` line could be naming; a name with a space has several readings. */
function namesIn(header: string): string[] {
  const names: string[] = [];
  const parts = header.split(' ');
  for (let cut = 1; cut < parts.length; cut += 1) {
    for (const side of [parts.slice(0, cut).join(' '), parts.slice(cut).join(' ')]) {
      const name = unquoted(side);
      names.push(name.replace(/^[ab]\//u, ''));
    }
  }
  return names;
}

/** Where the bounded git reader dropped the middle of an answer. */
const OMITTED = /\n\.\.\. \d+ characters omitted \.\.\.\n/u;

const CUT_OFF = '[text after a cut in the answer is left out, it may belong to a private file]\n';

/** Text up to a cut; what follows a cut starts in the middle of an unknown file. */
function beforeCut(section: string): string {
  const cut = OMITTED.exec(section);
  return cut === null ? section : section.slice(0, cut.index) + CUT_OFF;
}

/**
 * What stands before the first file header: a `show` answer starts with its commit
 * lines; anything else is the tail of a patch whose header was cut off, so it is dropped.
 */
function preamble(text: string, operation: string): string {
  return operation === 'show' && text.startsWith('commit ') ? beforeCut(text) : '';
}

/**
 * A patch with the sections of private files replaced by one line each, and
 * every stretch whose file header is missing (the size limit cut it) dropped.
 */
export function withoutPrivatePatches(
  text: string,
  guard: PrivateFileGuard,
  operation = 'diff',
): string {
  const [first = '', ...rest] = text.split(/^(?=diff --git )/mu);
  const head = first.startsWith('diff --git ') ? [first, ...rest] : rest;
  const lead = first.startsWith('diff --git ') ? '' : preamble(first, operation);
  const kept = head.map((section) => {
    const header = HEADER.exec(section.split('\n', 1)[0] ?? '')?.[1];
    if (header === undefined) return '';
    return namesIn(header).some((name) => guard.exclusionOf(name) !== undefined)
      ? LEFT_OUT
      : beforeCut(section);
  });
  return lead + kept.join('');
}

/** A git answer without the patches of private files; any other answer is returned as it came. */
export function withoutPrivateGitPatches(
  operation: string,
  value: unknown,
  guard: PrivateFileGuard,
): unknown {
  if (!PATCH_OPERATIONS.has(operation)) return value;
  if (typeof value !== 'object' || value === null || !('stdout' in value)) return value;
  const stdout = value.stdout;
  return typeof stdout === 'string'
    ? { ...value, stdout: withoutPrivatePatches(stdout, guard, operation) }
    : value;
}
