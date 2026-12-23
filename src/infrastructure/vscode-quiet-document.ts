import * as vscode from 'vscode';

import { opensUnchanged } from '../core/after-edit-checks';
import {
  isRealPathInsideWorkspace,
  resolveCanonicalWorkspacePath,
} from '../core/workspace-file-containment';

import { MAX_QUIET_DOCUMENT_BYTES } from './after-edit.constants';

import type { AfterEditTarget } from '../core/after-edit-checks.types';

export function targetUri(target: AfterEditTarget): vscode.Uri {
  const segments = target.path.replaceAll('\\', '/').split('/');
  return vscode.Uri.joinPath(vscode.Uri.parse(target.root), ...segments);
}

async function isInsideWorkspace(uri: vscode.Uri): Promise<boolean> {
  const folder = vscode.workspace.getWorkspaceFolder(uri);
  if (folder === undefined || uri.scheme !== 'file') return false;
  const root = await resolveCanonicalWorkspacePath(folder.uri.fsPath);
  return isRealPathInsideWorkspace(root, uri.fsPath);
}

/**
 * The document of a workspace file, opened in the background when it is not
 * open. No editor or tab is shown.
 *
 * Nothing for a file outside the open folders, a link that leaves them, a large
 * or binary file, and one that an editor would not show byte for byte.
 */
export async function openQuietly(uri: vscode.Uri): Promise<vscode.TextDocument | undefined> {
  if (!(await isInsideWorkspace(uri))) return undefined;
  const open = vscode.workspace.textDocuments.find(
    (document) => document.uri.toString() === uri.toString(),
  );
  if (open !== undefined) return open;
  try {
    const { size } = await vscode.workspace.fs.stat(uri);
    if (size > MAX_QUIET_DOCUMENT_BYTES) return undefined;
    const bytes = await vscode.workspace.fs.readFile(uri);
    const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
    if (!opensUnchanged(text)) return undefined;
    return await vscode.workspace.openTextDocument(uri, { encoding: 'utf8' });
  } catch {
    return undefined;
  }
}
