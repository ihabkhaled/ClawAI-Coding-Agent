import type { CreatedMedia, MediaProblemCode } from '../core/media-creation.types';
import type { MediaServerState } from './media-creation-client.types';

/** A creation that ended without a file. The message is plain English; `code` picks a translation. */
export class MediaCreationError extends Error {
  constructor(
    readonly code: MediaProblemCode,
    message: string,
    /** The server's own words, when it gave any. */
    readonly serverText?: string,
    /** After a stop: what became of the work on the server. */
    readonly server?: MediaServerState,
  ) {
    super(message);
    this.name = 'MediaCreationError';
  }
}

/** Where a file that was made but not saved can be saved from, and what the person is told. */
export interface MediaKeptTarget {
  readonly rootKey: string;
  readonly path: string;
}

/**
 * The file was made and the allowance was used, but fetching or saving it here
 * failed. Making it again would be paid for again, so the message says where it
 * is and the bytes, when they were fetched, stay on the error for a second save.
 */
export class MediaKeptError extends MediaCreationError {
  constructor(
    message: string,
    /** The file on the server, in the user's own account. */
    readonly fileId: string | undefined,
    /** What was fetched; absent when the download itself failed. */
    readonly made?: CreatedMedia | undefined,
    readonly target?: MediaKeptTarget | undefined,
  ) {
    super('SAVE_FAILED', message);
    this.name = 'MediaKeptError';
  }
}

/** What a tool or the command line gets back for a creation that ended without a saved file. */
export function mediaFailureResult(error: MediaCreationError): Record<string, unknown> {
  const kept = error instanceof MediaKeptError;
  return {
    created: false,
    reason: error.code,
    detail: error.message,
    ...(kept && error.fileId !== undefined ? { fileId: error.fileId } : {}),
    ...(kept ? { doNotCreateAgain: true } : {}),
  };
}
