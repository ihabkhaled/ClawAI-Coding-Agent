import { spawnSync } from 'node:child_process';
import { copyFileSync, lstatSync, mkdirSync } from 'node:fs';
import path from 'node:path';

const LIST_LIMIT_BYTES = 64 * 1024 * 1024;

function isFile(file) {
  try {
    return lstatSync(file).isFile();
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}

/**
 * Copies every file git could commit (tracked, and new ones no ignore rule
 * covers) from `root` into `destination`, and returns how many. A secret scan of
 * that copy leaves out downloaded editors and old test profiles, which can never
 * be committed, without adding an allowlist that the commit and CI scans would
 * share.
 */
export function copyCommittableFiles(root, destination) {
  const listed = spawnSync('git', ['ls-files', '-co', '--exclude-standard', '-z'], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: LIST_LIMIT_BYTES,
  });
  if (listed.status !== 0) {
    throw new Error(`git ls-files failed: ${listed.stderr ?? listed.error?.message ?? ''}`);
  }
  let copied = 0;
  for (const name of listed.stdout.split('\0')) {
    const source = path.join(root, name);
    if (name === '' || !isFile(source)) continue;
    const target = path.join(destination, name);
    mkdirSync(path.dirname(target), { recursive: true });
    copyFileSync(source, target);
    copied += 1;
  }
  return copied;
}
