import type { FileCreationFormat } from '../core/file-creation.types';
import type { ResearchRequester } from './research-client';
import type { z } from 'zod';

export interface FileCreationRequest {
  /** Already scrubbed: this is sent as it is. */
  readonly content: string;
  readonly format: FileCreationFormat;
  readonly title?: string | undefined;
}

export interface DownloadedBytes {
  readonly bytes: Uint8Array;
  readonly contentType: string | null;
}

/** The three calls the client makes, bound to a signed-in host by the editor or the SDK. */
export interface FileCreationTransport {
  readonly post: ResearchRequester;
  readonly get: <T>(path: string, schema: z.ZodType<T>, signal?: AbortSignal) => Promise<T>;
  /** Fails without a file when it is longer than `limitBytes`. */
  readonly download: (
    path: string,
    limitBytes: number,
    signal?: AbortSignal,
  ) => Promise<DownloadedBytes>;
}

/** Time, injected so the wait can be tested. */
export interface FileCreationClock {
  readonly now: () => number;
  readonly sleep: (ms: number, signal?: AbortSignal) => Promise<void>;
}

/** Text in, the finished and checked file out. */
export interface FileCreationPort {
  create(request: FileCreationRequest, signal?: AbortSignal): Promise<Uint8Array>;
}
