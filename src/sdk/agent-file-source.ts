import { lstatSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { buildFileAgentCatalog } from '../core/file-agent';
import {
  FILE_AGENT_EXTENSION,
  MAX_FILE_AGENT_BYTES,
  MAX_FILE_AGENTS,
} from '../core/file-agent.constants';

import type { FileAgentCatalog, FileAgentSourceFile } from '../core/file-agent.types';

function readAgentFile(directory: string, fileName: string): FileAgentSourceFile {
  const file = path.join(directory, fileName);
  try {
    // lstat does not follow a link, so a link is never a file here.
    const entry = lstatSync(file);
    if (!entry.isFile()) return { fileName, problem: 'not-a-file' };
    if (entry.size > MAX_FILE_AGENT_BYTES) return { fileName, problem: 'too-large' };
    const bytes = readFileSync(file);
    if (bytes.byteLength > MAX_FILE_AGENT_BYTES) return { fileName, problem: 'too-large' };
    return { fileName, content: new TextDecoder('utf-8', { fatal: true }).decode(bytes) };
  } catch {
    return { fileName, problem: 'unreadable' };
  }
}

function isMissing(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT';
}

/**
 * Reads `.clawai/agents/*.md` of a workspace with the editor's rules: never
 * through a link, never past the limits, and nothing at all when the folder
 * cannot be listed completely. The files are repository text, so what they say
 * is only ever used to narrow a sub-agent.
 */
export function readFileAgents(workspaceRoot: string): FileAgentCatalog {
  const parent = path.join(path.resolve(workspaceRoot), '.clawai');
  const directory = path.join(parent, 'agents');
  try {
    for (const folder of [parent, directory]) {
      if (!lstatSync(folder).isDirectory()) return buildFileAgentCatalog([], true);
    }
    const names = readdirSync(directory)
      .filter((name) => name.toLowerCase().endsWith(FILE_AGENT_EXTENSION))
      .sort((left, right) => left.localeCompare(right));
    if (names.length > MAX_FILE_AGENTS) return buildFileAgentCatalog([], true);
    return buildFileAgentCatalog(names.map((name) => readAgentFile(directory, name)));
  } catch (error) {
    return buildFileAgentCatalog([], !isMissing(error));
  }
}
