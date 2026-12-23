import { MediaKeptError } from '../backend/media-creation-error';
import { mediaPathCandidates, mediaSavePath } from '../core/media-creation';

import type { CreatedMedia } from '../core/media-creation.types';
import type { MediaFlowPorts, MediaFlowRequest, SavedMedia } from './media-creation-flow.types';

function assertTrusted(ports: MediaFlowPorts): void {
  if (!ports.workspace.isTrusted()) throw new Error('Trust the workspace to save media in it.');
}

/**
 * From a request to a saved file: the one path the agent's tool and the user's
 * commands share.
 *
 * Whatever can refuse does so before the plan is used. The trust is read again
 * after the wait, and the write itself refuses a name that was taken meanwhile.
 */
export async function createWorkspaceMedia(
  ports: MediaFlowPorts,
  request: MediaFlowRequest,
  signal?: AbortSignal,
): Promise<SavedMedia> {
  const { media, workspace } = ports;
  assertTrusted(ports);
  for (const candidate of mediaPathCandidates(request.model.kind, request.path)) {
    if (await workspace.exists(request.rootKey, candidate)) {
      throw new Error(`${candidate} already exists. Choose a new name; nothing was made.`);
    }
  }
  const made = await media.create(request, { signal });
  return saveMadeMedia(ports, request, made, signal);
}

/**
 * Saves a file that is already made. This is also the "Save again" step: it
 * never asks the server for another file, so it never uses the allowance.
 *
 * If it fails the file still exists in the account, and the error says so and
 * keeps the bytes, so the person or the agent does not make it (and pay) again.
 */
export async function saveMadeMedia(
  ports: MediaFlowPorts,
  target: { readonly rootKey: string; readonly path: string },
  made: CreatedMedia,
  signal?: AbortSignal,
): Promise<SavedMedia> {
  const path = mediaSavePath(target.path, made.type);
  try {
    assertTrusted(ports);
    await ports.workspace.write(
      { rootKey: target.rootKey, path, mimeType: made.type.mimeType, bytes: made.bytes },
      signal,
    );
  } catch (error: unknown) {
    const why = error instanceof Error ? ` ${error.message}` : '';
    throw new MediaKeptError(
      `It was made and is in your ClawAI account, but it could not be saved here.${why} Do not create it again: that would use your plan again.`,
      made.row.fileId,
      made,
      { rootKey: target.rootKey, path: target.path },
    );
  }
  return { path, made };
}
