import type {
  ConfigWithoutUpstream,
  ExpectedUpstream,
  PushLanding,
} from './write-scope-guard-upstream.types';

/** An existing upstream line of the branch, however it was written. */
const ANY_UPSTREAM_LINE = /^\s*(?:remote|merge)\s*=/iu;

/** Reads the landing out of a push result; undefined for anything that did not push. */
export function pushLanding(result: unknown): PushLanding | undefined {
  if (typeof result !== 'object' || result === null) return undefined;
  if (!('pushed' in result) || result.pushed !== true) return undefined;
  const upstream = 'upstream' in result ? result.upstream : undefined;
  if (typeof upstream !== 'object' || upstream === null) return {};
  if (!('remote' in upstream) || !('branch' in upstream)) return {};
  const { remote, branch } = upstream;
  return typeof remote === 'string' && typeof branch === 'string'
    ? { upstream: { remote, branch } }
    : {};
}

/** Bytes as text that never merges two different bytes, unlike a lossy UTF-8 decode. */
function bytesAsText(bytes: Buffer): string {
  return bytes.toString('latin1');
}

function escaped(value: string): string {
  return value.replaceAll(/["\\]/gu, String.raw`\$&`);
}

/** One entry exactly as git writes it: a tab, and quotes only where a comment sign needs them. */
function entryLine(key: string, value: string): string {
  const text = /[;#]/u.test(value) ? `"${escaped(value)}"` : escaped(value);
  return bytesAsText(Buffer.from(`\t${key} = ${text}`, 'utf8'));
}

/**
 * Splits `config` into the lines `takes` accepts inside the branch's own
 * section and all the others. A section left empty is dropped with its header.
 * Undefined when that section holds a continued line, where a line is not an entry.
 */
function withoutUpstream(
  config: Buffer,
  header: string,
  takes: (line: string) => boolean,
): ConfigWithoutUpstream | undefined {
  const lines = bytesAsText(config).split('\n');
  if (lines.at(-1) === '') lines.pop();
  const rest: string[] = [];
  const taken: string[] = [];
  let inside = false;
  for (const line of lines) {
    if (line.trimStart().startsWith('[')) inside = line.trim() === header;
    else if (inside && line.trimEnd().endsWith('\\')) return undefined;
    else if (inside && takes(line)) {
      taken.push(line);
      continue;
    }
    rest.push(line);
  }
  const isEmptySection = (line: string, index: number): boolean =>
    line.trim() === header && rest[index + 1]?.trimStart().startsWith('[') !== false;
  return { rest: rest.filter((line, index) => !isEmptySection(line, index)), taken };
}

/**
 * Whether the only difference between two `.git/config` files is the upstream
 * of this one branch: `remote` and `merge`, each written once, with exactly the
 * values our push asked for. Every other line must be the same, in the same
 * order, so anything a hook added in the same call fails this.
 */
export function isOnlyUpstreamChange(
  before: Buffer,
  after: Buffer,
  upstream: ExpectedUpstream,
): boolean {
  const header = bytesAsText(Buffer.from(`[branch "${escaped(upstream.branch)}"]`, 'utf8'));
  const expected = [
    entryLine('remote', upstream.remote),
    entryLine('merge', `refs/heads/${upstream.branch}`),
  ];
  const was = withoutUpstream(before, header, (line) => ANY_UPSTREAM_LINE.test(line));
  const now = withoutUpstream(after, header, (line) => expected.includes(line));
  if (was === undefined || now === undefined) return false;
  if (now.taken.length !== 2 || !expected.every((line) => now.taken.includes(line))) return false;
  return was.rest.length === now.rest.length && was.rest.every((line, i) => line === now.rest[i]);
}
