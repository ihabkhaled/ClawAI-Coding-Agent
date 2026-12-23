import { randomUUID } from 'node:crypto';

import * as vscode from 'vscode';

import { deliveredArtifactsFromReceipt } from '../core/delivered-artifact';
import { contentHash } from '../core/file-transaction';
import { isMissingPathError } from '../core/file-transaction-flat';
import { MEDIA_TOOL_NAME } from '../core/media-creation.constants';

import type { FileTransactionService } from '../services/file-transaction-service';
import type { MediaWorkspace, MediaWrite } from './media-creation-flow.types';
import type { VscodeFileTransactionAdapter } from './vscode-file-transaction-adapter';
import type { DeliveredArtifactSink } from './vscode-filesystem-tool-executor';

/** Saves created media in the open workspace, through the contained, undoable writes. */
export class VscodeMediaWorkspace implements MediaWorkspace {
  constructor(
    private readonly files: VscodeFileTransactionAdapter,
    private readonly transactions: FileTransactionService,
    private readonly artifacts: DeliveredArtifactSink,
  ) {}

  isTrusted(): boolean {
    return this.files.isTrusted();
  }

  async exists(rootKey: string, path: string): Promise<boolean> {
    const uri = await this.files.uriFor(rootKey, path, 'read');
    try {
      await vscode.workspace.fs.stat(uri);
      return true;
    } catch (error: unknown) {
      if (isMissingPathError(error)) return false;
      throw error;
    }
  }

  async write(input: MediaWrite, signal?: AbortSignal): Promise<void> {
    const preview = await this.transactions.preview(
      {
        transactionId: `create-media-${randomUUID()}`,
        summary: `Create ${input.path}`,
        operations: [
          {
            kind: 'artifact',
            rootKey: input.rootKey,
            path: input.path,
            mimeType: input.mimeType,
            sizeBytes: input.bytes.byteLength,
            contentHash: contentHash(input.bytes),
            provenance: MEDIA_TOOL_NAME,
            contentBase64: Buffer.from(input.bytes).toString('base64'),
          },
        ],
      },
      signal,
    );
    // An artifact write has no "must be new" rule of its own, so it is checked here.
    if (preview.prepared.some((prepared) => prepared.before.kind !== 'missing')) {
      throw new Error(`${input.path} appeared meanwhile, so the new file was not saved over it.`);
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
