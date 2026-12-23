import { z } from 'zod';

import { fileCreationCatalog, FileCreationError } from '../core/file-creation';
import {
  FILE_CREATION_TOOL_DESCRIPTION,
  FILE_CREATION_TOOL_PROPERTIES,
} from '../core/file-creation-tool.constants';
import { FILE_CREATION_TOOL_NAME } from '../core/file-creation.constants';

import { createWorkspaceFile } from './file-creation-flow';

import type { ToolDefinition, ToolInvocation } from '../core/runtime/runtime-tool-contracts';
import type {
  RuntimeToolExecutionOutput,
  RuntimeToolExecutorPort,
} from '../services/runtime-tool-dispatcher';
import type { FileCreationFlowPorts } from './file-creation-flow.types';

export const fileCreationToolDefinition: ToolDefinition = {
  schemaVersion: '2.0',
  name: FILE_CREATION_TOOL_NAME,
  version: '1.0.0',
  description: FILE_CREATION_TOOL_DESCRIPTION,
  operations: ['formats', 'create'],
  riskClasses: ['inspect', 'network'],
  targetIds: ['target:workspace'],
  inputSchema: {
    type: 'object',
    additionalProperties: false,
    properties: {
      rootKey: { type: 'string', maxLength: 100, description: 'The workspace root, for create.' },
      ...FILE_CREATION_TOOL_PROPERTIES,
    },
    required: [],
  },
};

const createSchema = z
  .object({
    rootKey: z.string().min(1).max(100),
    path: z.string().min(1),
    format: z.string().min(1).max(40).optional(),
    title: z.string().optional(),
    text: z.string().optional(),
    sourcePath: z.string().min(1).optional(),
  })
  .strict();

/**
 * `workspace.create-file` in the editor. The approval was given before this
 * runs; a refusal comes back as an answer the model can act on, with nothing
 * written, while a cancel and a refusal about the account go up as errors.
 */
export class FileCreationToolExecutor implements RuntimeToolExecutorPort {
  constructor(private readonly ports: FileCreationFlowPorts) {}

  async execute(
    invocation: ToolInvocation,
    signal?: AbortSignal,
  ): Promise<RuntimeToolExecutionOutput> {
    if (invocation.toolName !== FILE_CREATION_TOOL_NAME) {
      throw new Error('Unknown file creation tool');
    }
    if (invocation.operation === 'formats') {
      return { structured: { formats: fileCreationCatalog() } };
    }
    if (invocation.operation !== 'create') throw new Error('Unknown file creation operation');
    const input = createSchema.parse(invocation.arguments);
    try {
      const created = await createWorkspaceFile(this.ports, input, signal);
      return { structured: { created: true, ...created } };
    } catch (error: unknown) {
      if (!(error instanceof FileCreationError)) throw error;
      return {
        structured: { created: false, reason: error.problem, detail: error.message },
      };
    }
  }
}
