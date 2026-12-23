import { mediaMessage, sniffMediaType } from '../core/media-creation';
import { mediaProblemOf, readMediaReply, readMediaRow } from '../core/media-creation-reply';
import { MEDIA_MAX_BYTES } from '../core/media-creation.constants';
import { zeroRetentionPosture } from '../core/zero-retention-posture';

import {
  MEDIA_DOWNLOAD_ATTEMPTS,
  MEDIA_MAX_READ_FAILURES,
  MEDIA_POLL_MS,
  MEDIA_ROUTES,
  MEDIA_STOP_LOOKS,
  MEDIA_THREAD_TITLES,
  MEDIA_TOTAL_MS,
} from './media-creation-client.constants';
import { MediaCreationError, MediaKeptError } from './media-creation-error';
import { waitForCaller } from './response-lease';

import type {
  CreatedMedia,
  MediaCreationRequest,
  MediaProblemCode,
  MediaRow,
} from '../core/media-creation.types';
import type {
  MediaCreationPort,
  MediaCreationTiming,
  MediaCreationTransport,
  MediaServerState,
} from './media-creation-client.types';

/** How far one creation got, so a stop knows what there is to stop. */
interface Progress {
  threadId?: string;
  generationId?: string;
  /** The server says the generation is over; there is nothing left to cancel. */
  ended: boolean;
}

const PROBLEM_TEXT: Readonly<Record<MediaProblemCode, string>> = {
  REFUSED: 'The safety filter of ClawAI refused this request. It was not tried again.',
  PLAN: 'The plan or its allowance does not cover this.',
  NOT_MADE: 'The server answered without making a file.',
  FAILED: 'The server could not make this file.',
  TIMED_OUT: 'It took too long.',
  CANCELLED: 'It was stopped.',
  BAD_FILE: 'What came back is not a file of this kind, so it was not saved.',
  ZERO_RETENTION: 'Zero data retention is on, and the server has to store a file to make one.',
  SIGNED_OUT: 'Sign in to ClawAI first.',
  SAVE_FAILED:
    'It was made and is in your ClawAI account, but it could not be fetched here. Do not create it again: that would use your plan again.',
};

function problem(code: MediaProblemCode, serverText?: string): MediaCreationError {
  const said = serverText === undefined || serverText === '' ? '' : ` ClawAI said: ${serverText}`;
  return new MediaCreationError(code, `${PROBLEM_TEXT[code]}${said}`, serverText);
}

function pause(ms: number, signal: AbortSignal): Promise<void> {
  return waitForCaller(
    new Promise<void>((resolve) => {
      setTimeout(resolve, ms);
    }),
    signal,
  );
}

/** Reads until there is an answer. The signal ends the wait; so do five failed reads in a row. */
async function poll<T>(
  read: () => Promise<T | undefined>,
  pollMs: number,
  signal: AbortSignal,
): Promise<T> {
  let failures = 0;
  for (;;) {
    await pause(pollMs, signal);
    try {
      const found = await waitForCaller(read(), signal);
      if (found !== undefined) return found;
      failures = 0;
    } catch (error: unknown) {
      signal.throwIfAborted();
      failures += 1;
      if (error instanceof MediaCreationError || failures >= MEDIA_MAX_READ_FAILURES) throw error;
    }
  }
}

function rowProblem(row: MediaRow): MediaCreationError {
  if (row.state === 'cancelled') return problem('CANCELLED');
  if (row.state === 'timed-out') return problem('TIMED_OUT', row.errorMessage);
  return problem(mediaProblemOf(row.errorCode), row.errorMessage);
}

/** One creation: a message in a conversation of its own, then the row it started, then the file. */
class MediaCreation {
  private readonly progress: Progress = { ended: false };

  constructor(
    private readonly transport: MediaCreationTransport,
    private readonly request: MediaCreationRequest,
    private readonly pollMs: number,
  ) {}

  async run(signal: AbortSignal): Promise<CreatedMedia> {
    const { kind } = this.request.model;
    const threadId = await this.transport.openThread(MEDIA_THREAD_TITLES[kind], signal);
    this.progress.threadId = threadId;
    signal.throwIfAborted();
    await this.send(threadId, signal);
    const generationId = await poll(() => this.generationIn(threadId), this.pollMs, signal);
    this.progress.generationId = generationId;
    const row = await poll(() => this.endedRow(generationId), this.pollMs, signal);
    this.progress.ended = true;
    if (row.state !== 'completed') throw rowProblem(row);
    if (row.fileId === undefined) throw problem('BAD_FILE');
    const bytes = await this.fetchFile(row.fileId, kind, signal);
    const type = sniffMediaType(bytes);
    if (type?.kind !== kind) throw problem('BAD_FILE');
    return { bytes, type, row };
  }

  /** The file is already made and paid for, so a failed read is tried again before it is reported. */
  private async fetchFile(
    fileId: string,
    kind: MediaCreationRequest['model']['kind'],
    signal: AbortSignal,
  ): Promise<Uint8Array> {
    for (let attempt = 1; ; attempt += 1) {
      try {
        return await this.transport.download(fileId, MEDIA_MAX_BYTES[kind], signal);
      } catch {
        signal.throwIfAborted();
        if (attempt >= MEDIA_DOWNLOAD_ATTEMPTS) {
          throw new MediaKeptError(PROBLEM_TEXT.SAVE_FAILED, fileId);
        }
        await pause(this.pollMs, signal);
      }
    }
  }

  /** Stops what the server is still doing for this request. */
  async stop(): Promise<MediaServerState> {
    if (this.progress.ended) return 'finished';
    if (this.progress.threadId === undefined) return 'stopped';
    try {
      const id = this.progress.generationId ?? (await this.stopThread(this.progress.threadId));
      if (id !== undefined) await this.transport.cancel(`${this.route(id)}/cancel`);
      return 'stopped';
    } catch {
      return 'unknown';
    }
  }

  private async send(threadId: string, signal: AbortSignal): Promise<void> {
    const { model } = this.request;
    await this.transport.send(
      {
        threadId,
        content: mediaMessage(this.request),
        // The chat route starts an image or video model itself. It has no such path for
        // an audio model: there the server's own chat model makes the clip.
        ...(model.kind === 'audio'
          ? {}
          : {
              target: { provider: model.provider, model: model.model, name: model.displayName },
            }),
      },
      signal,
    );
  }

  private route(id: string): string {
    return `${MEDIA_ROUTES[this.request.model.kind]}/${encodeURIComponent(id)}`;
  }

  /** The conversation holds one question, so any answer in it is the answer to it. */
  private async generationIn(threadId: string): Promise<string | undefined> {
    const messages = await this.transport.messages(threadId);
    const answer = messages.find((message) => message.role === 'ASSISTANT');
    if (answer === undefined) return undefined;
    const reply = readMediaReply(this.request.model.kind, answer);
    if (reply.started) return reply.generationId;
    this.progress.ended = true;
    throw problem(reply.code, reply.text);
  }

  private async endedRow(id: string): Promise<MediaRow | undefined> {
    const row = readMediaRow(await this.transport.row(this.route(id)));
    return row.state === 'working' ? undefined : row;
  }

  /** The stop may cross a generation that is just starting, so look for one for a moment. */
  private async stopThread(threadId: string): Promise<string | undefined> {
    await this.transport.stopThread(threadId);
    for (let look = 0; look < MEDIA_STOP_LOOKS; look += 1) {
      const messages = await this.transport.messages(threadId);
      const answer = messages.find((message) => message.role === 'ASSISTANT');
      if (answer !== undefined) {
        const reply = readMediaReply(this.request.model.kind, answer);
        return reply.started ? reply.generationId : undefined;
      }
      await new Promise((resolve) => setTimeout(resolve, this.pollMs));
    }
    return undefined;
  }
}

const SERVER_TEXT: Readonly<Record<MediaServerState, string>> = {
  stopped: 'The server was told to stop too.',
  finished: 'The server had already finished, so no file was saved here.',
  unknown: 'The server could not be told to stop, so it may still finish and use the plan.',
};

/** The error the caller sees, once the server was told to stop. */
function endingError(
  error: unknown,
  caller: AbortSignal | undefined,
  timeout: AbortSignal,
  server: MediaServerState,
): Error {
  if (caller?.aborted !== true && !timeout.aborted) {
    return error instanceof Error ? error : new Error('The file could not be made.');
  }
  const code = caller?.aborted === true ? 'CANCELLED' : 'TIMED_OUT';
  const text = `${PROBLEM_TEXT[code]} ${SERVER_TEXT[server]}`;
  return new MediaCreationError(code, text, undefined, server);
}

/**
 * Makes one file on the user's own account. Nothing here makes the file twice, and only the download of a made file is retried: a refusal
 * by the safety filter, the plan or a provider ends the call with its reason.
 */
export function mediaCreationClient(
  transport: MediaCreationTransport,
  timing: MediaCreationTiming = {},
): MediaCreationPort {
  return {
    models: (signal) => transport.catalog(signal),
    create: async (request, options = {}) => {
      options.signal?.throwIfAborted();
      if (zeroRetentionPosture.active()) throw problem('ZERO_RETENTION');
      const timeout = AbortSignal.timeout(timing.totalMs ?? MEDIA_TOTAL_MS[request.model.kind]);
      const signal =
        options.signal === undefined ? timeout : AbortSignal.any([options.signal, timeout]);
      const creation = new MediaCreation(transport, request, timing.pollMs ?? MEDIA_POLL_MS);
      try {
        return await creation.run(signal);
      } catch (error: unknown) {
        const server = await creation.stop();
        throw endingError(error, options.signal, timeout, server);
      }
    },
  };
}
