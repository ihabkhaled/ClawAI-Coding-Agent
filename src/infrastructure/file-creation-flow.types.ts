import type { FileCreationPort } from '../backend/file-creation-client.types';
import type { FileCreationFormat } from '../core/file-creation.types';

export interface FileCreationWrite {
  readonly rootKey: string;
  readonly path: string;
  readonly mimeType: string;
  readonly bytes: Uint8Array;
}

/** What the flow needs from the open workspace; the VS Code one is `VscodeFileCreationWorkspace`. */
export interface FileCreationWorkspace {
  /** The user's own switch, read on every call. */
  switchedOn(): boolean;
  isTrusted(): boolean;
  /** The user's additions to the protected places. */
  protectedPaths(): readonly string[];
  exists(rootKey: string, path: string, signal?: AbortSignal): Promise<boolean>;
  /** The text of a workspace file, open edits included; refuses one that is too large or not text. */
  readText(rootKey: string, path: string, signal?: AbortSignal): Promise<string>;
  /** Writes a new file through the undoable transaction path; never over an existing one. */
  write(input: FileCreationWrite, signal?: AbortSignal): Promise<void>;
}

export interface FileCreationFlowPorts {
  readonly server: FileCreationPort;
  readonly workspace: FileCreationWorkspace;
}

export interface FileCreationFlowRequest {
  readonly rootKey: string;
  readonly path: string;
  readonly format?: string | undefined;
  readonly title?: string | undefined;
  /** Exactly one of the two. */
  readonly text?: string | undefined;
  readonly sourcePath?: string | undefined;
}

export interface CreatedWorkspaceFile {
  readonly path: string;
  readonly format: FileCreationFormat;
  readonly bytes: number;
  /** Source lines in which a credential was masked before sending. */
  readonly redactedLines: number;
}
