import { randomUUID } from 'node:crypto';

import { z } from 'zod';

import { createRequest, diagramFormatRows, renderRequest } from '../core/diagrams/diagram-request';
import {
  DIAGRAM_TOOL_DESCRIPTION,
  DIAGRAM_TOOL_INPUT_SCHEMA,
  DIAGRAM_TOOL_NAME,
} from '../core/diagrams/diagram-tool.constants';

import type { ToolDefinition, ToolInvocation } from '../core/runtime/runtime-tool-contracts';
import type { FileTransactionService } from '../services/file-transaction-service';
import type {
  RuntimeToolExecutionOutput,
  RuntimeToolExecutorPort,
} from '../services/runtime-tool-dispatcher';

export const diagramToolDefinition: ToolDefinition = {
  schemaVersion: '2.0',
  name: DIAGRAM_TOOL_NAME,
  version: '1.0.0',
  description: DIAGRAM_TOOL_DESCRIPTION,
  operations: ['formats', 'render', 'create'],
  riskClasses: ['inspect', 'workspace-write'],
  targetIds: ['target:workspace'],
  inputSchema: DIAGRAM_TOOL_INPUT_SCHEMA,
};

const rootKeySchema = z.object({ rootKey: z.string().min(1).max(100).default('workspace-1') });

/**
 * Makes diagram files on this machine. Nothing is uploaded. `create` is one file transaction, so
 * the policy decides it like any other new file, it can be undone, and it never overwrites.
 */
export class DiagramToolExecutor implements RuntimeToolExecutorPort {
  constructor(private readonly files: Pick<FileTransactionService, 'apply' | 'preview'>) {}

  async execute(
    invocation: ToolInvocation,
    signal?: AbortSignal,
  ): Promise<RuntimeToolExecutionOutput> {
    if (invocation.toolName !== DIAGRAM_TOOL_NAME) throw new Error('Unknown diagram tool');
    signal?.throwIfAborted();
    if (invocation.operation === 'formats') {
      return { structured: { formats: diagramFormatRows() } };
    }
    if (invocation.operation === 'render') {
      const { format, content, nodes, edges, groups } = renderRequest(invocation.arguments);
      return { structured: { format: format.id, content, nodes, edges, groups } };
    }
    if (invocation.operation !== 'create') throw new Error('Unknown diagram operation');
    return this.create(invocation, signal);
  }

  private async create(
    invocation: ToolInvocation,
    signal: AbortSignal | undefined,
  ): Promise<RuntimeToolExecutionOutput> {
    const { rootKey } = rootKeySchema.parse(invocation.arguments);
    const { path, format, content, nodes, edges, groups } = createRequest(invocation.arguments);
    const preview = await this.files.preview(
      {
        transactionId: `diagram:${randomUUID()}`,
        summary: `Create the ${format.name} diagram ${path}`,
        operations: [{ kind: 'create', rootKey, path, content, beforeHash: null }],
      },
      signal,
    );
    const receipt = await this.files.apply(preview, signal);
    return { structured: { receipt, format: format.id, nodes, edges, groups } };
  }
}
