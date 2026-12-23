import type { MediaCreationPort } from '../backend/media-creation-client.types';
import type { CreatedMedia, MediaCreationRequest } from '../core/media-creation.types';

export interface MediaWrite {
  readonly rootKey: string;
  readonly path: string;
  readonly mimeType: string;
  readonly bytes: Uint8Array;
}

/** What the flow needs from the open workspace. */
export interface MediaWorkspace {
  isTrusted(): boolean;
  exists(rootKey: string, path: string): Promise<boolean>;
  /** Writes a new file through the undoable transaction path; never over an existing one. */
  write(input: MediaWrite, signal?: AbortSignal): Promise<void>;
}

export interface MediaFlowPorts {
  readonly media: MediaCreationPort;
  readonly workspace: MediaWorkspace;
}

export interface MediaFlowRequest extends MediaCreationRequest {
  readonly rootKey: string;
  readonly path: string;
}

export interface SavedMedia {
  readonly path: string;
  readonly made: CreatedMedia;
}
