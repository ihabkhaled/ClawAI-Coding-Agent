import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The most each shipped bundle may weigh, in bytes. A bundle that grows past its
 * line fails `package:audit`, so a size jump is a decision made in the change that
 * causes it (raise the line there, say why) and not something found in a release.
 *
 * Measured on 2026-12-22 before the bulk batch: extension.js 3.8 MB, headless.mjs
 * 1.7 MB, playwright-runtime.js 7.6 MB. The lines leave room for the batch (the
 * source grew about half) and for no more than that.
 */
export const BUNDLE_SIZE_CEILINGS = {
  'dist/extension.js': 6_000_000,
  'dist/headless.mjs': 3_000_000,
  'dist/sdk.mjs': 3_000_000,
  'dist/playwright-runtime.js': 8_000_000,
};

/**
 * The bundles over their ceiling, as `{ file, bytes, ceiling }`. A bundle that does
 * not exist is skipped: the audit runs on a fresh checkout before any build.
 * `sizeOf` and `ceilings` are parameters so the rule can be tested without a build.
 */
export function bundlesOverCeiling(root, ceilings = BUNDLE_SIZE_CEILINGS, sizeOf = fileSize) {
  return Object.entries(ceilings).flatMap(([file, ceiling]) => {
    const bytes = sizeOf(join(root, file));
    return bytes !== undefined && bytes > ceiling ? [{ file, bytes, ceiling }] : [];
  });
}

function fileSize(path) {
  return existsSync(path) ? statSync(path).size : undefined;
}

/** One line a person can act on. */
export function describeOverrun({ file, bytes, ceiling }) {
  const megabytes = (value) => (value / 1_000_000).toFixed(2);
  return `${file} is ${megabytes(bytes)} MB, over its ${megabytes(ceiling)} MB ceiling (scripts/bundle-size.mjs)`;
}
