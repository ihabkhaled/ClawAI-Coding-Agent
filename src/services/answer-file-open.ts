import * as vscode from 'vscode';

import { fetchCreatedFile } from '../backend/file-creation-client';
import { MEDIA_ROUTES } from '../backend/media-creation-client.constants';
import { sniffMediaType } from '../core/media-creation';
import { readMediaRow } from '../core/media-creation-reply';
import { MEDIA_MAX_BYTES } from '../core/media-creation.constants';

import { backendFileTransport } from './backend-file-creation';
import { mediaTransportFor } from './backend-media-creation';
import { privateCopy, saveAs } from './chat-file-offer';

import type { BackendClient } from '../backend/backend-client';
import type { AnswerFile } from '../core/answer-attachments.types';

interface FetchedFile {
  readonly format: string;
  readonly bytes: Uint8Array;
}

/** A finished media job's file. What comes back must be the kind that was asked for. */
async function fetchMedia(
  client: BackendClient,
  file: AnswerFile & { kind: 'audio' | 'image' | 'video' },
): Promise<FetchedFile> {
  const transport = mediaTransportFor(client);
  const signal = new AbortController().signal;
  const row = readMediaRow(await transport.row(`${MEDIA_ROUTES[file.kind]}/${file.id}`));
  if (row.fileId === undefined) throw new Error(vscode.l10n.t('It is not ready yet.'));
  const bytes = await transport.download(row.fileId, MEDIA_MAX_BYTES[file.kind], signal);
  const type = sniffMediaType(bytes);
  if (type?.kind !== file.kind) throw new Error(vscode.l10n.t('It is not ready yet.'));
  return { bytes, format: (type.extensions[0] ?? file.kind).replace(/^\./u, '') };
}

/** Fetches one file of an answer and opens or saves it, only because the person pressed a button. */
export async function openAnswerFile(
  client: BackendClient,
  action: 'open' | 'save',
  file: AnswerFile,
): Promise<void> {
  try {
    const { format, bytes } =
      file.kind === 'file'
        ? await fetchCreatedFile(
            backendFileTransport(() => client),
            file.id,
          )
        : await fetchMedia(client, { id: file.id, kind: file.kind });
    const name = `clawai-${file.kind}-${file.id}.${format}`;
    if (action === 'open') await vscode.env.openExternal(await privateCopy(name, bytes));
    else await saveAs(name, format, bytes);
  } catch (error: unknown) {
    void vscode.window.showWarningMessage(
      vscode.l10n.t(
        'The file from the chat could not be fetched: {0} You can get it from your files on the web.',
        error instanceof Error ? error.message : String(error),
      ),
    );
  }
}
