import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import * as vscode from 'vscode';

import { fetchCreatedFile } from '../backend/file-creation-client';

import { backendFileTransport } from './backend-file-creation';

import type { BackendClient } from '../backend/backend-client';
import type { FileCreationTransport } from '../backend/file-creation-client.types';

/** The file jobs already offered in this window, so a later turn does not offer one again. */
const offered = new Set<string>();

/** The job behind the newest answer, when the server answered with a file. */
async function fileJobOf(
  backend: () => BackendClient,
  threadId: string,
): Promise<string | undefined> {
  // Newest first.
  const messages = await backend().listMessages(threadId, 5);
  const answer = messages.find((message) => message.role === 'ASSISTANT');
  const { type, generationId } = (answer?.metadata ?? {}) as Record<string, unknown>;
  return type === 'file_generation' && typeof generationId === 'string' ? generationId : undefined;
}

function askWhere(format: string, name: string): Thenable<vscode.Uri | undefined> {
  const folder = vscode.workspace.workspaceFolders?.[0]?.uri;
  return vscode.window.showSaveDialog({
    ...(folder === undefined
      ? {}
      : { defaultUri: folder.with({ path: `${folder.path}/${name}` }) }),
    filters: { [format.toUpperCase()]: [format] },
  });
}

/** A copy only this user can read: the shared temp folder of a Linux machine is not private. */
export async function privateCopy(name: string, bytes: Uint8Array): Promise<vscode.Uri> {
  const path = join(await mkdtemp(join(tmpdir(), 'clawai-file-')), name);
  await writeFile(path, bytes, { mode: 0o600, flag: 'wx' });
  return vscode.Uri.file(path);
}

/** Writes the file where the person chooses; nothing is written when they cancel. */
export async function saveAs(name: string, format: string, bytes: Uint8Array): Promise<void> {
  const target = await askWhere(format, name);
  if (target !== undefined) await vscode.workspace.fs.writeFile(target, bytes);
}

async function openOrSave(format: string, id: string, bytes: Uint8Array): Promise<void> {
  const open = vscode.l10n.t('Open');
  const save = vscode.l10n.t('Save as…');
  const choice = await vscode.window.showInformationMessage(
    vscode.l10n.t('Your {0} file is ready.', format.toUpperCase()),
    open,
    save,
  );
  if (choice === undefined) return;
  const name = `clawai-file-${id}.${format}`;
  if (choice === open) {
    await vscode.env.openExternal(await privateCopy(name, bytes));
    return;
  }
  await saveAs(name, format, bytes);
}

/**
 * A chat answer that says "Making your file" carries no file. This waits for it
 * and offers to open or save it.
 */
export async function offerChatFile(
  backend: () => BackendClient,
  threadId: string,
  transport: FileCreationTransport = backendFileTransport(backend),
): Promise<void> {
  // A conversation that cannot be read has no file to speak of: nothing is said.
  const id = await fileJobOf(backend, threadId).catch(() => undefined);
  if (id === undefined || offered.has(id)) return;
  offered.add(id);
  try {
    const { format, bytes } = await fetchCreatedFile(transport, id);
    await openOrSave(format, id, bytes);
  } catch (error: unknown) {
    void vscode.window.showWarningMessage(
      vscode.l10n.t(
        'The file from the chat could not be fetched: {0} You can get it from your files on the web.',
        error instanceof Error ? error.message : String(error),
      ),
    );
  }
}
