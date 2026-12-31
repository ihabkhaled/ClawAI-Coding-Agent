import { setTimeout as delay } from 'node:timers/promises';

import { z } from 'zod';

import { raceAbort } from '../core/abort-race';

import { BackendRequestError } from './backend-errors';
import { uploadedFileSchema, type UploadedFile } from './contracts';
import {
  CHUNKED_UPLOAD_ATTEMPTS,
  CHUNKED_UPLOAD_CHUNK_CHARS,
  CHUNKED_UPLOAD_RETRY_AFTER_CAP_MS,
  CHUNKED_UPLOAD_RETRY_BASE_MS,
  CHUNKED_UPLOAD_THRESHOLD_BYTES,
  UPLOAD_ANSWER_WAIT_MS,
  UPLOAD_LATE_ANSWER_TIMEOUT_MS,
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
 * The server finishes what it was asked even when the caller gives up, and an
 * unread answer leaves nobody holding the id. So a stop, or a wait that ran out,
 * ends at once for the caller while the request stays open, and `undo` removes
 * what arrives afterwards. A connection that drops still loses the id.
 */
async function createOrUndo<T>(
  send: (timeoutMs: number) => Promise<T>,
  signal: AbortSignal | undefined,
  undo: (created: T) => Promise<unknown>,
): Promise<T> {
  signal?.throwIfAborted();
  const sent = send(UPLOAD_LATE_ANSWER_TIMEOUT_MS);
  const overdue = new AbortController();
  const timer = setTimeout(() => {
    overdue.abort(new BackendRequestError('ClawAI request timed out.', 0, true));
  }, UPLOAD_ANSWER_WAIT_MS);
  const waiting = signal === undefined ? overdue.signal : AbortSignal.any([signal, overdue.signal]);
  try {
    const created = await raceAbort(sent, waiting);
    signal?.throwIfAborted();
    return created;
  } catch (error: unknown) {
    // Best effort: a request that failed created nothing.
    if (waiting.aborted) void sent.then(undo).catch(() => undefined);
    throw error;
  } finally {
    clearTimeout(timer);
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
  const session = await createOrUndo(
    (timeoutMs) =>
      request('/files/upload/chunked/init', uploadSessionSchema, {
        timeoutMs,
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
    return await createOrUndo(
      (timeoutMs) =>
        request(`${base}/complete`, uploadedFileSchema, { body: {}, method: 'POST', timeoutMs }),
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
  return createOrUndo(
    (timeoutMs) =>
      request('/files/upload', uploadedFileSchema, {
        timeoutMs,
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
