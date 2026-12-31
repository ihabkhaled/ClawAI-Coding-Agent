import { setTimeout as delay } from 'node:timers/promises';

import { z } from 'zod';

import { raceAbort } from '../core/abort-race';

import { uploadedFileSchema, type UploadedFile } from './contracts';
import {
  CHUNKED_UPLOAD_ATTEMPTS,
  CHUNKED_UPLOAD_CHUNK_CHARS,
  CHUNKED_UPLOAD_COMPLETE_TIMEOUT_MS,
  CHUNKED_UPLOAD_RETRY_AFTER_CAP_MS,
  CHUNKED_UPLOAD_RETRY_BASE_MS,
  CHUNKED_UPLOAD_THRESHOLD_BYTES,
} from './file-client.constants';

import type { ChatAttachment } from '../core/chat-attachment';
import type { FileRequester, FileRetryWait } from './file-client.types';

const uploadSessionSchema = z.object({ uploadId: z.string().min(1).max(255) }).loose();

const wait: FileRetryWait = async (ms, signal) => {
  await delay(ms, undefined, signal === undefined ? undefined : { signal });
};

/** A refusal the server will repeat (too large, not found, bad request) is not worth another try. */
function isFinalRefusal(error: unknown): boolean {
  const status = (error as { status?: unknown }).status;
  return (
    typeof status === 'number' && status >= 400 && status < 500 && status !== 408 && status !== 429
  );
}

async function sendChunk(
  request: FileRequester,
  path: string,
  content: string,
  signal: AbortSignal | undefined,
  pause: FileRetryWait,
): Promise<void> {
  for (let attempt = 1; ; attempt += 1) {
    signal?.throwIfAborted();
    try {
      await request(path, z.unknown(), {
        body: { content },
        method: 'POST',
        ...(signal === undefined ? {} : { signal }),
      });
      return;
    } catch (error: unknown) {
      signal?.throwIfAborted();
      if (attempt >= CHUNKED_UPLOAD_ATTEMPTS || isFinalRefusal(error)) throw error;
      const asked = (error as { retryAfterMs?: number }).retryAfterMs ?? 0;
      await pause(
        Math.max(
          CHUNKED_UPLOAD_RETRY_BASE_MS * 2 ** (attempt - 1),
          Math.min(asked, CHUNKED_UPLOAD_RETRY_AFTER_CAP_MS),
        ),
        signal,
      );
    }
  }
}

/**
 * Sends a request that creates something, without the Stop signal.
 *
 * The server finishes what it was asked even when the connection is dropped, and
 * a dropped answer leaves nobody holding the id. So a stop ends the wait at once
 * and `undo` removes what arrives afterwards.
 */
async function createUnlessStopped<T>(
  send: () => Promise<T>,
  signal: AbortSignal | undefined,
  undo: (created: T) => Promise<unknown>,
): Promise<T> {
  if (signal === undefined) return send();
  signal.throwIfAborted();
  const sent = send();
  try {
    const created = await raceAbort(sent, signal);
    signal.throwIfAborted();
    return created;
  } catch (error: unknown) {
    // Best effort: a request that failed created nothing.
    if (signal.aborted) void sent.then(undo).catch(() => undefined);
    throw error;
  }
}

/**
 * A large attachment, in pieces.
 *
 * The server scans the assembled file before `complete` answers, so no piece is
 * usable on its own. A failed or cancelled upload gives its session back.
 */
async function uploadInChunks(
  request: FileRequester,
  input: ChatAttachment,
  signal: AbortSignal | undefined,
  pause: FileRetryWait,
): Promise<UploadedFile> {
  const totalChunks = Math.ceil(input.content.length / CHUNKED_UPLOAD_CHUNK_CHARS);
  const sessionPath = (uploadId: string): string =>
    `/files/upload/chunked/${encodeURIComponent(uploadId)}`;
  const session = await createUnlessStopped(
    () =>
      request('/files/upload/chunked/init', uploadSessionSchema, {
        body: {
          filename: input.filename,
          mimeType: input.mimeType,
          sizeBytes: input.sizeBytes,
          totalChunks,
        },
        method: 'POST',
      }),
    signal,
    (opened) => request(sessionPath(opened.uploadId), z.unknown(), { method: 'DELETE' }),
  );
  const base = sessionPath(session.uploadId);
  try {
    for (let index = 0; index < totalChunks; index += 1) {
      const start = index * CHUNKED_UPLOAD_CHUNK_CHARS;
      const content = input.content.slice(start, start + CHUNKED_UPLOAD_CHUNK_CHARS);
      await sendChunk(request, `${base}/chunks/${String(index)}`, content, signal, pause);
    }
    return await createUnlessStopped(
      () =>
        request(`${base}/complete`, uploadedFileSchema, {
          body: {},
          method: 'POST',
          timeoutMs: CHUNKED_UPLOAD_COMPLETE_TIMEOUT_MS,
        }),
      signal,
      (file) => deleteFile(request, file.id),
    );
  } catch (error: unknown) {
    // Best effort and without the signal: it is already aborted when the user cancelled.
    await request(base, z.unknown(), { method: 'DELETE' }).catch(() => undefined);
    throw error;
  }
}

/**
 * Uploads one attachment.
 *
 * Only the fields the contract names are sent. A `ChatAttachment` carries
 * local bookkeeping as well, and forwarding the whole object would ship
 * whatever is added to it next without anyone deciding to.
 */
export async function uploadFile(
  request: FileRequester,
  input: ChatAttachment,
  signal?: AbortSignal,
  pause: FileRetryWait = wait,
): Promise<UploadedFile> {
  if (input.sizeBytes > CHUNKED_UPLOAD_THRESHOLD_BYTES) {
    return uploadInChunks(request, input, signal, pause);
  }
  return createUnlessStopped(
    () =>
      request('/files/upload', uploadedFileSchema, {
        body: {
          content: input.content,
          filename: input.filename,
          mimeType: input.mimeType,
          sizeBytes: input.sizeBytes,
        },
        method: 'POST',
      }),
    signal,
    (file) => deleteFile(request, file.id),
  );
}

export async function deleteFile(request: FileRequester, id: string): Promise<void> {
  await request(`/files/${encodeURIComponent(id)}`, z.unknown(), { method: 'DELETE' });
}
