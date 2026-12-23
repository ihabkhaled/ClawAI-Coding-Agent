import { PACKAGE_RUN_FIELDS } from './protected-paths.constants';

/** The fields of a manifest that run code, in one comparable text; undefined when it is not readable. */
function runFields(text: string): string | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text.startsWith('\uFEFF') ? text.slice(1) : text);
  } catch {
    return undefined;
  }
  if (typeof parsed !== 'object' || parsed === null) return undefined;
  const manifest = new Map<string, unknown>(Object.entries(parsed));
  return JSON.stringify(PACKAGE_RUN_FIELDS.map((field) => manifest.get(field) ?? null));
}

/**
 * Whether writing `after` over `before` changes what a package.json can run:
 * its scripts, hook settings or package manager. Content that cannot be read as
 * JSON counts as a change; a missing or broken file before counts as empty.
 */
export function packageRunFieldsChanged(
  before: string | undefined,
  after: string | undefined,
): boolean {
  const next = after === undefined ? undefined : runFields(after);
  if (next === undefined) return true;
  return next !== (runFields(before ?? '{}') ?? runFields('{}'));
}
