const ESCAPED_BYTES: Readonly<Record<string, number>> = {
  a: 7,
  b: 8,
  t: 9,
  n: 10,
  v: 11,
  f: 12,
  r: 13,
  '"': 34,
  '\\': 92,
};

function partBytes(part: string): Buffer {
  if (!part.startsWith('\\')) return Buffer.from(part, 'utf8');
  const code = part.slice(1);
  if (/^[0-7]{3}$/u.test(code)) return Buffer.from([Number.parseInt(code, 8) & 0xff]);
  const byte = ESCAPED_BYTES[code];
  return byte === undefined ? Buffer.from(part, 'utf8') : Buffer.from([byte]);
}

/** Git quotes a path holding non-ASCII or control characters, C style: `"src/\303\251.ts"`. */
function unquoteGitPath(line: string): string {
  if (line.length < 2 || !line.startsWith('"') || !line.endsWith('"')) return line;
  const parts = line.slice(1, -1).split(/(\\[0-7]{3}|\\.)/u);
  return Buffer.concat(parts.map(partBytes)).toString('utf8');
}

/** The paths in `git diff --name-only` output, unquoted, each once. */
export function parseConflictedPaths(output: string): string[] {
  const paths = output
    .split(/\r?\n/u)
    .filter((line) => line.length > 0)
    .map(unquoteGitPath);
  return [...new Set(paths)];
}
