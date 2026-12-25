import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { z } from 'zod';

import { isPathInside } from '../core/path-inside';

import type { GitBaselineStore } from '../infrastructure/git-program-baseline.types';

const entriesSchema = z.record(z.string(), z.string());

/**
 * Baselines on disk, so a later run does not trust what an earlier run's command
 * planted. Kept only where a sandboxed command cannot write: outside the
 * workspace and the temporary folders.
 */
export function gitProgramFileStore(
  stateDirectory: string,
  temporaryFolders: readonly string[] = [os.tmpdir()],
): GitBaselineStore {
  const folder = path.join(path.resolve(stateDirectory), 'git-program-baselines');
  const file = (key: string): string | undefined => {
    const workspace = path.basename(key) === '.git' ? path.dirname(key) : key;
    const writable = [workspace, ...temporaryFolders].some((root) => isPathInside(root, folder));
    const name = createHash('sha256').update(key).digest('hex');
    return writable ? undefined : path.join(folder, `${name}.json`);
  };
  return {
    get: (key) => {
      const target = file(key);
      if (target === undefined) return undefined;
      try {
        return entriesSchema.parse(JSON.parse(readFileSync(target, 'utf8')));
      } catch (error) {
        // A missing file is no baseline; a broken one trusts nothing.
        return error instanceof Error && 'code' in error && error.code === 'ENOENT'
          ? undefined
          : {};
      }
    },
    set: (key, entries) => {
      const target = file(key);
      if (target === undefined) return;
      mkdirSync(folder, { recursive: true });
      writeFileSync(target, JSON.stringify(entries), { encoding: 'utf8', mode: 0o600 });
    },
  };
}
