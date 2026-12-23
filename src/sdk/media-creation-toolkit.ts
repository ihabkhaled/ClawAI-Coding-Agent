import path from 'node:path';

import {
  MediaCreationError,
  MediaKeptError,
  mediaFailureResult,
} from '../backend/media-creation-error';
import {
  isMediaKind,
  mediaArgumentsSchema,
  mediaOptionProblem,
  mediaPathCandidates,
  mediaSavePath,
  requireMediaModel,
} from '../core/media-creation';
import { mediaModelsResult, mediaToolResult } from '../core/media-creation-result';
import {
  MEDIA_TOOL_DESCRIPTION,
  MEDIA_TOOL_NAME,
  MEDIA_TOOL_PROPERTIES,
} from '../core/media-creation.constants';

import { assertNewMediaPath, saveMedia } from './media-creation-save';
import { MEDIA_APPROVAL_NOTE, MEDIA_TOOL_OPERATIONS } from './media-creation-tool.constants';
import { optInToolkit } from './opt-in-toolkit';

import type { CreatedMedia } from '../core/media-creation.types';
import type { AgentToolCall, AgentToolkit } from './agent-sdk.types';
import type { MediaToolkitOptions } from './media-creation-tool.types';
import type { AgentApprovalRequest, AgentPermissions } from './workspace-toolkit.types';

type Arguments = AgentToolCall['arguments'];

/** Plan, model, length, shape and file first: a question on a terminal is cut short, a long prompt is not. */
function shownFirst(request: AgentApprovalRequest): AgentApprovalRequest {
  if (request.toolName !== MEDIA_TOOL_NAME || !isMediaKind(request.operation)) return request;
  const { model, seconds, shape, path: file, ...rest } = request.arguments;
  const named = Object.entries({ model, seconds, shape, path: file }).filter(
    ([, value]) => value !== undefined,
  );
  // The note is ours: an argument of the same name must not take its place.
  const others = Object.entries(rest).filter(([name]) => name !== 'note');
  return {
    ...request,
    arguments: { note: MEDIA_APPROVAL_NOTE, ...Object.fromEntries([...named, ...others]) },
  };
}

function askingInOrder(permissions: AgentPermissions): AgentPermissions {
  const { approve } = permissions;
  if (approve === undefined) return permissions;
  return { ...permissions, approve: (request) => approve(shownFirst(request)) };
}

/** The file is made and paid for: a failed save must say so, not look like nothing happened. */
function keepIfNotSaved(save: () => void, made: CreatedMedia): void {
  try {
    save();
  } catch (error: unknown) {
    const why = error instanceof Error ? ` ${error.message}` : '';
    throw new MediaKeptError(
      `It was made and is in your ClawAI account, but it could not be saved here.${why} Do not create it again: that would use your plan again.`,
      made.row.fileId,
      made,
    );
  }
}

async function create(
  options: MediaToolkitOptions,
  operation: string,
  args: Arguments,
  signal: AbortSignal | undefined,
): Promise<Record<string, unknown>> {
  if (!isMediaKind(operation)) throw new Error('Unknown media operation');
  const { permissions, port } = options;
  const workspace = path.resolve(options.workspace);
  const input = mediaArgumentsSchema.parse(args);
  const wrong = mediaOptionProblem(operation, input);
  if (wrong !== undefined) throw new Error(wrong);
  // The format is known only once it is made, so every name it could get is checked before.
  for (const candidate of mediaPathCandidates(operation, input.path)) {
    assertNewMediaPath(workspace, candidate, permissions);
  }
  const model = requireMediaModel(await port.models(signal), operation, input.model);
  const request = { ...input, model };
  try {
    const made = await port.create(request, { signal });
    const saved = mediaSavePath(input.path, made.type);
    keepIfNotSaved(() => {
      saveMedia(workspace, saved, made.bytes, permissions);
    }, made);
    return { created: true, ...mediaToolResult(request, made, saved, input.path) };
  } catch (error: unknown) {
    if (!(error instanceof MediaCreationError) || signal?.aborted === true) throw error;
    return mediaFailureResult(error);
  }
}

/**
 * `workspace.create-media` for the command line and the SDK. Listing models is
 * free. Making a file needs the `http-write` and `write` grants and a yes from
 * the approver every time; with nobody to ask, it is refused.
 */
export function mediaCreationToolkit(options: MediaToolkitOptions): AgentToolkit {
  const toolkit = optInToolkit(
    {
      name: MEDIA_TOOL_NAME,
      description: MEDIA_TOOL_DESCRIPTION,
      operations: MEDIA_TOOL_OPERATIONS,
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        properties: MEDIA_TOOL_PROPERTIES,
        required: [],
      },
      runsUnasked: ['models'],
      execute: async (operation, args, signal) =>
        operation === 'models'
          ? mediaModelsResult(await options.port.models(signal))
          : create(options, operation, args, signal),
    },
    askingInOrder(options.permissions),
  );
  return {
    ...toolkit,
    authorize: async (call) => {
      if (call.operation !== 'models' && !options.permissions.allow.includes('write')) return false;
      return toolkit.authorize === undefined ? false : toolkit.authorize(call);
    },
  };
}
