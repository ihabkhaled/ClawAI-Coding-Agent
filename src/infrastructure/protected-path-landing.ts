import { lstatSync, readFileSync, readlinkSync, realpathSync } from 'node:fs';
import path from 'node:path';

import { isPathInside } from '../core/path-inside';

/** How many dangling links are followed, one into the next, before giving up. */
const MAX_LINKS = 16;

/** Larger manifests than this are not compared, which counts as "cannot tell". */
const MAX_TEXT_BYTES = 4 * 1024 * 1024;

/**
 * Where a path really lands: its nearest existing ancestor with links and
 * Windows short names resolved, and the rest appended. A link whose target does
 * not exist yet is followed too, because writing to it creates the target.
 */
function landingOf(target: string, links = 0): string {
  const rest: string[] = [];
  let current = target;
  for (;;) {
    const stats = lstatSync(current, { throwIfNoEntry: false });
    if (stats !== undefined) {
      const real = realOrUndefined(current);
      if (real !== undefined) return path.join(real, ...rest);
      if (stats.isSymbolicLink() && links < MAX_LINKS) {
        const folder = realpathSync.native(path.dirname(current));
        return landingOf(path.resolve(folder, readlinkSync(current), ...rest), links + 1);
      }
    }
    const parent = path.dirname(current);
    if (parent === current) return target;
    rest.unshift(path.basename(current));
    current = parent;
  }
}

function realOrUndefined(existing: string): string | undefined {
  try {
    return realpathSync.native(existing);
  } catch {
    return undefined;
  }
}

/** Inside the root: relative to it, and once more with the root's last two folder names in front. */
function spellings(root: string, target: string): readonly string[] {
  if (!isPathInside(root, target)) return [target];
  const relative = path.relative(root, target).split(path.sep).join('/');
  // A workspace opened at `.github` or `.github/workflows` itself: the relative
  // path alone would not show it. Only two names, so a workspace that merely
  // lives somewhere below such a folder is not protected as a whole.
  const tail = root.split(path.sep).slice(-2).join('/');
  return [relative, `${tail}/${relative}`];
}

/**
 * How the disk sees `raw`, before and after links: relative to `root` when it
 * is inside, whole when it is outside. Empty when the root is not a folder here.
 */
export function landingPaths(root: string, raw: string): readonly string[] {
  if (!path.isAbsolute(root)) return [];
  try {
    const realRoot = realpathSync.native(root);
    const written = path.resolve(root, raw.replaceAll('\\', '/'));
    const lexical = isPathInside(path.resolve(root), written)
      ? path.join(realRoot, path.relative(path.resolve(root), written))
      : written;
    const found = [lexical, landingOf(lexical)].flatMap((target) => spellings(realRoot, target));
    return [...new Set(found)];
  } catch {
    return [];
  }
}

/** A small text file inside or under `root`, or undefined when it is missing, too big or not a file. */
export function readSmallText(root: string, raw: string): string | undefined {
  if (!path.isAbsolute(root)) return undefined;
  try {
    const target = path.resolve(root, raw.replaceAll('\\', '/'));
    const stats = lstatSync(realpathSync.native(target));
    if (!stats.isFile() || stats.size > MAX_TEXT_BYTES) return undefined;
    return readFileSync(target, 'utf8');
  } catch {
    return undefined;
  }
}
