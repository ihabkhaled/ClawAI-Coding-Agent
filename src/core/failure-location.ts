import { MAX_FAILURE_LOCATIONS, MAX_LOCATION_TOKEN_CHARS } from './failure-location.constants';
import { trimTrailing } from './trim-characters';

import type { FailureLocation } from './failure-location.types';

const separatorPattern = /[\s"'`()<>[\],]+/u;
const positionPattern = /^(\d{1,7})(?::\d{1,7})?$/u;
const fileNamePattern = /[^\\/:]\.[A-Za-z][A-Za-z0-9]{0,7}$/u;
const testNamePattern = /(?:^|[\\/._-])(?:tests?|specs?|__tests__)(?:[\\/._-]|$)/iu;

/** `C:\a.ts:3:4` has a colon that is not a position, so a drive letter is skipped. */
function splitPosition(token: string): { path: string; position: string } {
  const from = /^[A-Za-z]:[\\/]/u.test(token) ? 2 : 0;
  const colon = token.indexOf(':', from);
  return colon < 0
    ? { path: token, position: '' }
    : { path: token.slice(0, colon), position: token.slice(colon + 1) };
}

function parseToken(raw: string): FailureLocation | undefined {
  if (raw.length > MAX_LOCATION_TOKEN_CHARS || raw.includes('://')) return undefined;
  const { path, position } = splitPosition(trimTrailing(raw, '.:;'));
  if (!fileNamePattern.test(path) || path.includes('node_modules')) return undefined;
  const line = Number.parseInt(positionPattern.exec(position)?.[1] ?? '', 10);
  return Number.isNaN(line) || line < 1 ? { path } : { path, line };
}

function rank(location: FailureLocation): number {
  return (testNamePattern.test(location.path) ? 2 : 0) + (location.line === undefined ? 0 : 1);
}

/**
 * The files a test runner's output points at, most likely culprit first.
 *
 * Read as words rather than as one runner's format, because every runner
 * prints `path:line` somewhere. A test file with a line comes first, then a
 * test file, then any other file. The output is untrusted: these are only
 * names, and the caller must still prove each one is a file of this workspace.
 */
export function findFailureLocations(output: string): FailureLocation[] {
  const found = new Map<string, FailureLocation>();
  for (const token of output.split(separatorPattern)) {
    const location = parseToken(token);
    if (location === undefined) continue;
    const known = found.get(location.path);
    if (known === undefined || (known.line === undefined && location.line !== undefined)) {
      found.set(location.path, location);
    }
  }
  return [...found.values()]
    .sort((left, right) => rank(right) - rank(left))
    .slice(0, MAX_FAILURE_LOCATIONS);
}
