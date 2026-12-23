import {
  MediaCreationToolExecutor,
  mediaCreationToolDefinition,
} from '../infrastructure/media-creation-tool-executor';
import { VscodeMediaWorkspace } from '../infrastructure/vscode-media-workspace';
import { currentOptInToolValues } from '../infrastructure/vscode-opt-in-tool-settings';

import type { RuntimeStudioWorkspaceTools } from './runtime-studio.types';
import type { RuntimeToolRegistration } from './runtime-tool-router';

/**
 * `workspace.create-media`. Registered whenever the studio hands over the port,
 * offered only while the user's own setting is on; the executor reads that
 * setting again on every call.
 */
export function mediaToolRegistrations(
  parts: RuntimeStudioWorkspaceTools,
): RuntimeToolRegistration[] {
  if (parts.media === undefined) return [];
  const workspace = new VscodeMediaWorkspace(parts.files, parts.transactions, parts.artifacts);
  return [
    {
      definition: mediaCreationToolDefinition,
      executor: new MediaCreationToolExecutor(
        { media: parts.media, workspace },
        () => currentOptInToolValues().mediaCreationEnabled === true,
      ),
    },
  ];
}
