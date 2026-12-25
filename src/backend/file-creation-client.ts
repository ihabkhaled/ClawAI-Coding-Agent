import { z } from 'zod';

import { FileCreationError, fileCreationFormats, isFileOfFormat } from '../core/file-creation';
import {
  FILE_CREATION_FORMATS,
  FILE_CREATION_MAX_FILE_BYTES,
} from '../core/file-creation.constants';
import { refusalCodeOf } from '../core/limit-refusal';

import { abortableSleep } from './backend-retry';
import {
  FILE_CREATION_EXPORT_PATH,
  FILE_CREATION_FAILED_STATUSES,
  FILE_CREATION_JOB_PATH,
  FILE_CREATION_MAX_READ_FAILURES,
  FILE_CREATION_POLL_FIRST_MS,
  FILE_CREATION_POLL_GROWTH,
  FILE_CREATION_POLL_MAX_MS,
  FILE_CREATION_ROUTE_MISSING,
  FILE_CREATION_WAIT_MS,
} from './file-creation-client.constants';

import type { FileCreationFormat } from '../core/file-creation.types';
import type {
  FileCreationClock,
  FileCreationPort,
  FileCreationRequest,
  FileCreationTransport,
} from './file-creation-client.types';

// An id becomes part of a path, so it may not hold anything that changes one.
const idSchema = z.string().regex(/^[\w-]{1,64}$/u);

const startedSchema = z.object({ generationId: idSchema }).loose();

/** `downloadUrl` is left out on purpose: the address is built here, never taken from an answer. */
const jobSchema = z
  .object({
    status: z.string(),
    format: z.string().optional(),
    assets: z
      .array(z.object({ id: idSchema, sizeBytes: z.number().nullable().optional() }).loose())
      .default([]),
  })
  .loose();

type FinishedAsset = z.infer<typeof jobSchema>['assets'][number];

const SYSTEM_CLOCK: FileCreationClock = { now: () => Date.now(), sleep: abortableSleep };

/** The HTTP status of an editor or a headless error; they are different classes. */
function statusOf(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null || !('status' in error)) return undefined;
  return typeof error.status === 'number' ? error.status : undefined;
}

/**
 * The reason behind a refused start. A refusal about the account (plan, quota,
 * credit, sign-in) is passed on untouched, so it keeps its own message and button.
 */
function startFailure(error: Error): Error {
  const status = statusOf(error);
  if (status === undefined || refusalCodeOf(error) !== undefined) return error;
  if (FILE_CREATION_ROUTE_MISSING.has(status)) return new FileCreationError('old-server');
  if (status === 429) return new FileCreationError('busy');
  if (status === 400 || status === 413 || status === 422) return new FileCreationError('refused');
  return error;
}

async function start(
  transport: FileCreationTransport,
  request: FileCreationRequest,
  signal: AbortSignal | undefined,
): Promise<string> {
  try {
    const started = await transport.post(FILE_CREATION_EXPORT_PATH, startedSchema, {
      method: 'POST',
      body: {
        content: request.content,
        format: FILE_CREATION_FORMATS[request.format].server,
        ...(request.title === undefined ? {} : { title: request.title }),
      },
      ...(signal === undefined ? {} : { signal }),
    });
    return started.generationId;
  } catch (error: unknown) {
    signal?.throwIfAborted();
    if (error instanceof Error) throw startFailure(error);
    throw error;
  }
}

/** A dropped connection or a server error may pass; anything else is an answer. */
function mayPass(error: unknown): boolean {
  const status = statusOf(error);
  return status !== undefined && (status === 0 || status === 429 || status >= 500);
}

/** Waits for the finished file: growing pauses, a hard end, and a stop on cancel. */
async function finishedAsset(
  transport: FileCreationTransport,
  jobPath: string,
  signal: AbortSignal | undefined,
  clock: FileCreationClock,
): Promise<FinishedAsset & { readonly format: string | undefined }> {
  const deadline = clock.now() + FILE_CREATION_WAIT_MS;
  let pause = FILE_CREATION_POLL_FIRST_MS;
  let failures = 0;
  while (clock.now() < deadline) {
    await clock.sleep(pause, signal);
    signal?.throwIfAborted();
    pause = Math.min(pause * FILE_CREATION_POLL_GROWTH, FILE_CREATION_POLL_MAX_MS);
    try {
      const job = await transport.get(jobPath, jobSchema, signal);
      failures = 0;
      if (FILE_CREATION_FAILED_STATUSES.has(job.status)) throw new FileCreationError('failed');
      const [asset] = job.assets;
      if (job.status === 'COMPLETED') {
        if (asset === undefined) throw new FileCreationError('failed');
        return { ...asset, format: job.format };
      }
    } catch (error: unknown) {
      signal?.throwIfAborted();
      failures += 1;
      if (!mayPass(error) || failures >= FILE_CREATION_MAX_READ_FAILURES) throw error;
    }
  }
  throw new FileCreationError('timed-out');
}

async function download(
  transport: FileCreationTransport,
  path: string,
  asset: FinishedAsset,
  request: FileCreationRequest,
  signal: AbortSignal | undefined,
): Promise<Uint8Array> {
  const size = asset.sizeBytes ?? undefined;
  if (size !== undefined && size > FILE_CREATION_MAX_FILE_BYTES) {
    throw new FileCreationError('file-too-large');
  }
  try {
    const file = await transport.download(path, FILE_CREATION_MAX_FILE_BYTES, signal);
    const whole = size === undefined || size === file.bytes.byteLength;
    if (
      !whole ||
      !isFileOfFormat(file.bytes, file.contentType, FILE_CREATION_FORMATS[request.format])
    ) {
      throw new FileCreationError('bad-file');
    }
    return file.bytes;
  } catch (error: unknown) {
    signal?.throwIfAborted();
    if (statusOf(error) === 410) throw new FileCreationError('expired');
    throw error;
  }
}

/**
 * Turns text into a finished file on the ClawAI server and brings it back.
 *
 * The start is sent once: it makes a job, so repeating it could make two. The
 * server has no route to stop a job, so a cancel only stops the waiting. The
 * server keeps the text in the user's file history, which is why the start is
 * refused under zero data retention before it leaves this machine.
 */
export async function createFileOnServer(
  transport: FileCreationTransport,
  request: FileCreationRequest,
  signal?: AbortSignal,
  clock: FileCreationClock = SYSTEM_CLOCK,
): Promise<Uint8Array> {
  signal?.throwIfAborted();
  const generationId = await start(transport, request, signal);
  const jobPath = `${FILE_CREATION_JOB_PATH}/${generationId}`;
  const asset = await finishedAsset(transport, jobPath, signal, clock);
  return download(transport, `${jobPath}/assets/${asset.id}/download`, asset, request, signal);
}

/**
 * The file the server is already making for a chat answer. Its kind is taken
 * from the known list only, so no word from the server ever names a local file.
 */
export async function fetchCreatedFile(
  transport: FileCreationTransport,
  generationId: string,
  signal?: AbortSignal,
  clock: FileCreationClock = SYSTEM_CLOCK,
): Promise<{ readonly format: FileCreationFormat; readonly bytes: Uint8Array }> {
  const jobPath = `${FILE_CREATION_JOB_PATH}/${idSchema.parse(generationId)}`;
  const asset = await finishedAsset(transport, jobPath, signal, clock);
  const format = fileCreationFormats().find(
    (name) => FILE_CREATION_FORMATS[name].server === asset.format,
  );
  if (format === undefined) throw new FileCreationError('bad-file');
  const request = { content: '', title: '', format };
  const path = `${jobPath}/assets/${asset.id}/download`;
  return { format, bytes: await download(transport, path, asset, request, signal) };
}

export function fileCreationPort(transport: FileCreationTransport): FileCreationPort {
  return { create: (request, signal) => createFileOnServer(transport, request, signal) };
}
