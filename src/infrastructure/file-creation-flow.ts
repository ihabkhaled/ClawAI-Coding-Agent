import {
  FileCreationError,
  planFileCreation,
  prepareFileSource,
  prepareFileTitle,
} from '../core/file-creation';
import { isSafeRelativeWorkspacePath } from '../core/workspace-path-policy';

import type {
  CreatedWorkspaceFile,
  FileCreationFlowPorts,
  FileCreationFlowRequest,
  FileCreationWorkspace,
} from './file-creation-flow.types';

function assertAllowed(workspace: FileCreationWorkspace): void {
  if (!workspace.switchedOn()) throw new FileCreationError('switched-off');
  if (!workspace.isTrusted()) throw new FileCreationError('untrusted');
}

async function sourceText(
  workspace: FileCreationWorkspace,
  request: FileCreationFlowRequest,
  signal: AbortSignal | undefined,
): Promise<string> {
  const { text, sourcePath } = request;
  if (sourcePath === undefined) {
    if (text === undefined) throw new FileCreationError('no-source');
    return text;
  }
  if (text !== undefined) throw new FileCreationError('no-source');
  // The same rule as a target: no `..`, no absolute path, no file that names a credential.
  if (!isSafeRelativeWorkspacePath(sourcePath)) throw new FileCreationError('unsafe-path');
  return workspace.readText(request.rootKey, sourcePath, signal);
}

/**
 * Text to a finished file in the workspace: the one path the agent's tool and
 * the user's command share.
 *
 * Everything that can refuse does so before any text leaves this machine. The
 * switch and the trust are read again after the wait, because the server can
 * take minutes and either may have changed; the write itself refuses a file
 * that appeared under the same name meanwhile.
 */
export async function createWorkspaceFile(
  ports: FileCreationFlowPorts,
  request: FileCreationFlowRequest,
  signal?: AbortSignal,
): Promise<CreatedWorkspaceFile> {
  const { workspace, server } = ports;
  assertAllowed(workspace);
  const plan = planFileCreation({
    path: request.path,
    format: request.format,
    protectedPaths: workspace.protectedPaths(),
  });
  if (await workspace.exists(request.rootKey, plan.path, signal)) {
    throw new FileCreationError('already-exists');
  }
  const source = prepareFileSource(await sourceText(workspace, request, signal));
  const title = prepareFileTitle(request.title);
  const bytes = await server.create(
    { content: source.content, format: plan.format, ...(title === undefined ? {} : { title }) },
    signal,
  );
  signal?.throwIfAborted();
  assertAllowed(workspace);
  await workspace.write(
    { rootKey: request.rootKey, path: plan.path, mimeType: plan.spec.mimeType, bytes },
    signal,
  );
  return {
    path: plan.path,
    format: plan.format,
    bytes: bytes.byteLength,
    redactedLines: source.redactedLines,
  };
}
