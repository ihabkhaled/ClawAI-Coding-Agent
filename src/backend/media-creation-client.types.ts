import type { CreatedMedia, MediaCreationRequest, MediaModel } from '../core/media-creation.types';

/** A stored chat message, reduced to what the reply is read from. */
export interface MediaChatMessage {
  readonly role: string;
  readonly content: string;
  readonly metadata?: unknown;
}

export interface MediaSendInput {
  readonly threadId: string;
  readonly content: string;
  /** Absent lets the server choose the chat model that makes the audio. */
  readonly target?: { readonly provider: string; readonly model: string; readonly name: string };
}

/**
 * The signed-in calls a creation needs. Every one is a route the web chat uses
 * too; the extension and the command line each supply their own.
 */
export interface MediaCreationTransport {
  readonly catalog: (signal?: AbortSignal) => Promise<readonly MediaModel[]>;
  /** Opens an archived conversation of its own, so the user's history stays clean. */
  readonly openThread: (title: string, signal: AbortSignal) => Promise<string>;
  readonly send: (input: MediaSendInput, signal: AbortSignal) => Promise<void>;
  readonly messages: (threadId: string) => Promise<readonly MediaChatMessage[]>;
  readonly stopThread: (threadId: string) => Promise<void>;
  /** GET of a generation row. */
  readonly row: (path: string) => Promise<unknown>;
  /** POST that cancels a generation. */
  readonly cancel: (path: string) => Promise<void>;
  readonly download: (fileId: string, maxBytes: number, signal: AbortSignal) => Promise<Uint8Array>;
}

/** `stopped`: it accepted the stop. `finished`: it was already done. `unknown`: it could not be told. */
export type MediaServerState = 'stopped' | 'finished' | 'unknown';

/** Waiting knobs, shortened in tests. */
export interface MediaCreationTiming {
  readonly pollMs?: number;
  readonly totalMs?: number;
}

export interface MediaCreationOptions {
  readonly signal?: AbortSignal | undefined;
}

export interface MediaCreationPort {
  readonly models: (signal?: AbortSignal) => Promise<readonly MediaModel[]>;
  readonly create: (
    request: MediaCreationRequest,
    options?: MediaCreationOptions,
  ) => Promise<CreatedMedia>;
}
