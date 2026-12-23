import { createHash } from 'node:crypto';

import { isSensitiveWorkspacePath } from '../core/workspace-path-policy';

import type { ModelTeamChangePorts } from './model-team-change.types';

const NEW_FILES = 30;
const NEW_FILE_BYTES = 65_536;

/** Untracked files by name. Git quotes unusual names; those start with a quote and are skipped. */
function untrackedPaths(status: string): string[] {
  return status
    .split('\n')
    .filter((line) => line.startsWith('? ') && !line.startsWith('? "'))
    .map((line) => line.slice(2).trimEnd());
}

async function newFileSection(ports: ModelTeamChangePorts, path: string): Promise<string> {
  const header = `diff --git a/${path} b/${path}\n`;
  // Named only, so it is counted as withheld; its content is not even read.
  if (isSensitiveWorkspacePath(path) || ports.isExcluded(path)) return header;
  const text = await ports.readText(path, NEW_FILE_BYTES);
  if (text === undefined || text.includes('\0')) {
    return `${header}new file, content not shown\n`;
  }
  const lines = text.split('\n').map((line) => `+${line}`);
  return `${header}new file\n${lines.join('\n')}\n`;
}

/**
 * Everything not committed yet, new files included, as one diff.
 *
 * Refused anywhere but at the top of a repository: from a subfolder git reports
 * the whole repository, which would send files the user did not open here.
 */
export async function readModelTeamChange(
  ports: ModelTeamChangePorts,
): Promise<string | undefined> {
  if (!(await ports.isRepositoryTop())) return undefined;
  const [diff, status] = await Promise.all([ports.git('diff'), ports.git('status')]);
  const sections: string[] = [];
  for (const path of untrackedPaths(status).slice(0, NEW_FILES)) {
    sections.push(await newFileSection(ports, path));
  }
  const separator = diff.length === 0 || diff.endsWith('\n') ? '' : '\n';
  return `${diff}${separator}${sections.join('')}`;
}

export function changeIdentity(change: string): string {
  return createHash('sha256').update(change).digest('hex');
}
