import * as vscode from 'vscode';

import {
  FILE_AGENT_EXTENSION,
  MAX_FILE_AGENT_BYTES,
  MAX_FILE_AGENTS,
} from '../core/file-agent.constants';

import type {
  FileAgentListing,
  FileAgentSourceFile,
  FileAgentSourcePort,
} from '../core/file-agent.types';

const NONE: FileAgentListing = { unreadable: false, files: [] };
const REFUSED: FileAgentListing = { unreadable: true, files: [] };

function isMissing(error: unknown): boolean {
  return error instanceof vscode.FileSystemError && error.code === 'FileNotFound';
}

async function readAgentFile(
  uri: vscode.Uri,
  fileName: string,
  kind: vscode.FileType,
): Promise<FileAgentSourceFile> {
  // A link reports `SymbolicLink | File`, so equality refuses it too.
  if (kind !== vscode.FileType.File) return { fileName, problem: 'not-a-file' };
  try {
    const { size } = await vscode.workspace.fs.stat(uri);
    if (size > MAX_FILE_AGENT_BYTES) return { fileName, problem: 'too-large' };
    const bytes = await vscode.workspace.fs.readFile(uri);
    if (bytes.byteLength > MAX_FILE_AGENT_BYTES) return { fileName, problem: 'too-large' };
    return { fileName, content: new TextDecoder('utf-8', { fatal: true }).decode(bytes) };
  } catch {
    return { fileName, problem: 'unreadable' };
  }
}

/** Reads `.clawai/agents/*.md` of the selected folder, never through a link. */
export class VscodeFileAgentSource implements FileAgentSourcePort {
  constructor(private readonly projectFolder: () => vscode.Uri | undefined) {}

  async list(): Promise<FileAgentListing> {
    const folder = this.projectFolder();
    if (folder === undefined) return NONE;
    const parent = vscode.Uri.joinPath(folder, '.clawai');
    const directory = vscode.Uri.joinPath(parent, 'agents');
    let entries: [string, vscode.FileType][];
    try {
      for (const uri of [parent, directory]) {
        const { type } = await vscode.workspace.fs.stat(uri);
        if (type !== vscode.FileType.Directory) return REFUSED;
      }
      entries = await vscode.workspace.fs.readDirectory(directory);
    } catch (error: unknown) {
      return isMissing(error) ? NONE : REFUSED;
    }
    const markdown = entries
      .filter(([fileName]) => fileName.toLowerCase().endsWith(FILE_AGENT_EXTENSION))
      .sort(([left], [right]) => left.localeCompare(right));
    if (markdown.length > MAX_FILE_AGENTS) return REFUSED;
    const files: FileAgentSourceFile[] = [];
    for (const [fileName, kind] of markdown) {
      files.push(await readAgentFile(vscode.Uri.joinPath(directory, fileName), fileName, kind));
    }
    return { unreadable: false, files };
  }
}
