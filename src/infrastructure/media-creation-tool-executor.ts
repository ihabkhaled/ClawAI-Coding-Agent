import { z } from 'zod';

import { MediaCreationError, mediaFailureResult } from '../backend/media-creation-error';
import {
  isMediaKind,
  mediaArgumentsSchema,
  mediaOptionProblem,
  requireMediaModel,
} from '../core/media-creation';
import { mediaModelsResult, mediaToolResult } from '../core/media-creation-result';
import {
  MEDIA_SETTING,
  MEDIA_TOOL_DESCRIPTION,
  MEDIA_TOOL_NAME,
  MEDIA_TOOL_PROPERTIES,
} from '../core/media-creation.constants';

import { createWorkspaceMedia } from './media-creation-flow';

import type { ToolDefinition, ToolInvocation } from '../core/runtime/runtime-tool-contracts';
import type {
  RuntimeToolExecutionOutput,
  RuntimeToolExecutorPort,
} from '../services/runtime-tool-dispatcher';
import type { MediaFlowPorts } from './media-creation-flow.types';

export const mediaCreationToolDefinition: ToolDefinition = {
  schemaVersion: '2.0',
  name: MEDIA_TOOL_NAME,
  version: '1.0.0',
  description: MEDIA_TOOL_DESCRIPTION,
  operations: ['models', 'image', 'audio', 'video'],
  riskClasses: ['inspect', 'network'],
  targetIds: ['target:workspace'],
  inputSchema: {
    type: 'object',
    additionalProperties: false,
    properties: {
      ...MEDIA_TOOL_PROPERTIES,
      rootKey: {
        type: 'string',
        maxLength: 100,
        description: 'Workspace root; default workspace-1.',
      },
    },
    required: [],
  },
};

const createSchema = mediaArgumentsSchema
  .extend({ rootKey: z.string().min(1).max(100).default('workspace-1') })
  .strict();

/**
 * `workspace.create-media` in the editor. The approval was given before this
 * runs. A refusal comes back as an answer the model can pass on, so it is not
 * mistaken for a fault to retry; a stopped run goes up as an error.
 */
export class MediaCreationToolExecutor implements RuntimeToolExecutorPort {
  constructor(
    private readonly ports: MediaFlowPorts,
    private readonly switchedOn: () => boolean,
  ) {}

  async execute(
    invocation: ToolInvocation,
    signal?: AbortSignal,
  ): Promise<RuntimeToolExecutionOutput> {
    const { toolName, operation } = invocation;
    if (toolName !== MEDIA_TOOL_NAME) throw new Error('Unknown media tool');
    if (!this.switchedOn()) {
      throw new Error(`${MEDIA_TOOL_NAME} is off. The user turns it on: ${MEDIA_SETTING}.`);
    }
    if (operation === 'models') {
      return { structured: mediaModelsResult(await this.ports.media.models(signal)) };
    }
    if (!isMediaKind(operation)) throw new Error('Unknown media operation');
    const input = createSchema.parse(invocation.arguments);
    const wrong = mediaOptionProblem(operation, input);
    if (wrong !== undefined) throw new Error(wrong);
    const model = requireMediaModel(await this.ports.media.models(signal), operation, input.model);
    const request = { ...input, model };
    try {
      const { path, made } = await createWorkspaceMedia(this.ports, request, signal);
      return { structured: { created: true, ...mediaToolResult(request, made, path, input.path) } };
    } catch (error: unknown) {
      if (!(error instanceof MediaCreationError) || signal?.aborted === true) throw error;
      return { structured: mediaFailureResult(error) };
    }
  }
}
