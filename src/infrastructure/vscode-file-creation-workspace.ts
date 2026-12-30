import { randomUUID } from 'node:crypto';

import * as vscode from 'vscode';

import { deliveredArtifactsFromReceipt } from '../core/delivered-artifact';
import { FileCreationError } from '../core/file-creation';
import {
  FILE_CREATION_MAX_SOURCE_BYTES,
  FILE_CREATION_SETTING,
  FILE_CREATION_TOOL_NAME,
} from '../core/file-creation.constants';
import { contentHash } from '../core/file-transaction';
import { isMissingPathError } from '../core/file-transaction-flat';

import { editorPrivateGuard } from './vscode-private-files';

import type { FileTransactionService } from '../services/file-transaction-service';
import type { FileCreationWorkspace, FileCreationWrite } from './file-creation-flow.types';
import type { VscodeFileTransactionAdapter } from './vscode-file-transaction-adapter';
import type { DeliveredArtifactSink } from './vscode-filesystem-tool-executor';

/**
 * Whether file creation is on: the default, unless the user turned it off. The
 * USER value only: a cloned repository's settings must not be able to change it.
 * A value that is not a boolean counts as off.
 */
export function fileCreationSwitchedOn(): boolean {
  const inspected = vscode.workspace.getConfiguration('clawAI').inspect(FILE_CREATION_SETTING);
  const chosen: unknown = inspected?.globalValue;
  return chosen === undefined || chosen === true;
}

/** File creation in the open workspace, through the contained reads and the undoable writes. */
export class VscodeFileCreationWorkspace implements FileCreationWorkspace {
  constructor(
    private readonly files: VscodeFileTransactionAdapter,
    private readonly transactions: FileTransactionService,
    private readonly artifacts: DeliveredArtifactSink,
    readonly protectedPaths: () => readonly string[],
  ) {}

  switchedOn(): boolean {
    return fileCreationSwitchedOn();
  }

  isTrusted(): boolean {
    return this.files.isTrusted();
  }

  async exists(rootKey: string, path: string, signal?: AbortSignal): Promise<boolean> {
    signal?.throwIfAborted();
    const uri = await this.files.uriFor(rootKey, path, 'read');
    try {
      await vscode.workspace.fs.stat(uri);
      return true;
    } catch (error: unknown) {
      if (isMissingPathError(error)) return false;
      throw error;
    }
  }

  async readText(rootKey: string, path: string, signal?: AbortSignal): Promise<string> {
    signal?.throwIfAborted();
    // The text goes to a server to be converted, so a file the user keeps private is never read.
    editorPrivateGuard(this.files.rootUri(rootKey), 'tool').assertAllowed(path);
    const uri = await this.files.uriFor(rootKey, path, 'read');
    const { size } = await vscode.workspace.fs.stat(uri);
    if (size > FILE_CREATION_MAX_SOURCE_BYTES) throw new FileCreationError('source-too-large');
    const file = await this.files.snapshot(
      { kind: 'update', rootKey, path, content: '', beforeHash: null },
      signal,
    );
    if (file.kind !== 'file' || file.text === undefined) {
      throw new FileCreationError('binary-source');
    }
    return file.text;
  }

  async write(input: FileCreationWrite, signal?: AbortSignal): Promise<void> {
    editorPrivateGuard(this.files.rootUri(input.rootKey), 'tool').assertAllowed(input.path);
    const preview = await this.transactions.preview(
      {
        transactionId: `create-file-${randomUUID()}`,
        summary: `Create ${input.path}`,
        operations: [
          {
            kind: 'artifact',
            rootKey: input.rootKey,
            path: input.path,
            mimeType: input.mimeType,
            sizeBytes: input.bytes.byteLength,
            contentHash: contentHash(input.bytes),
            provenance: FILE_CREATION_TOOL_NAME,
            contentBase64: Buffer.from(input.bytes).toString('base64'),
          },
        ],
      },
      signal,
    );
    if (preview.prepared.some((prepared) => prepared.before.kind !== 'missing')) {
      throw new FileCreationError('already-exists');
    }
    const receipt = await this.transactions.apply(preview, signal);
    this.artifacts.record(
      deliveredArtifactsFromReceipt(
        receipt,
        (rootKey, path) =>
          vscode.Uri.joinPath(this.files.workspaceRootUri(rootKey), ...path.split('/')).fsPath,
      ),
    );
  }
}

/**
 * The same workspace for the user's own command. The person picked the text and
 * the place and confirms every file, so the switch that guards the agent's tool
 * does not apply; trust, protected paths and the scan of what is sent still do.
 */
export class UserCommandFileCreationWorkspace extends VscodeFileCreationWorkspace {
  override switchedOn(): boolean {
    return true;
  }
}
