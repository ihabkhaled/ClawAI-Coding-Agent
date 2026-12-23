import { existsSync } from 'node:fs';
import path from 'node:path';

import { createRequest, diagramFormatRows, renderRequest } from '../core/diagrams/diagram-request';
import {
  DIAGRAM_TOOL_DESCRIPTION,
  DIAGRAM_TOOL_INPUT_SCHEMA,
  DIAGRAM_TOOL_NAME,
} from '../core/diagrams/diagram-tool.constants';
import { containedPath } from '../core/workspace-containment';
import { isSafeRelativeWorkspacePath } from '../core/workspace-path-policy';

import { DIAGRAM_TOOL_OPERATIONS } from './diagram-tool.constants';
import { runFileTool } from './file-tools';
import { authorizeWithProtectedPaths } from './protected-write-check';
import { guardToolResult } from './tool-result-guard';
import { assertScopedCall, createWriteScope } from './write-scope';

import type { AgentToolCall, AgentToolkit } from './agent-sdk.types';
import type { AgentPermissions, WorkspaceMemory } from './workspace-toolkit.types';
import type { WriteScope } from './write-scope.types';

function grantedOperations(permissions: AgentPermissions): string[] {
  return Object.entries(DIAGRAM_TOOL_OPERATIONS)
    .filter(
      ([, category]) => permissions.offerRefused === true || permissions.allow.includes(category),
    )
    .map(([operation]) => operation);
}

/** Written by the file tool's own `create`, under the same write scope, and never over a file. */
function createDiagram(
  call: AgentToolCall,
  workspace: string,
  scope: WriteScope | undefined,
): unknown {
  const rendered = createRequest(call.arguments);
  if (!isSafeRelativeWorkspacePath(rendered.path)) {
    throw new Error('workspace.diagram create needs a path inside the workspace.');
  }
  const args = { path: rendered.path, content: rendered.content };
  if (scope !== undefined) {
    assertScopedCall(
      { toolName: 'workspace.file', operation: 'create', arguments: args },
      workspace,
      scope,
    );
  }
  if (existsSync(containedPath(workspace, rendered.path))) {
    throw new Error(`${rendered.path} already exists. Choose another name.`);
  }
  runFileTool('create', args, workspace);
  const { format, nodes, edges, groups } = rendered;
  return { written: rendered.path, format: format.id, nodes, edges, groups };
}

function executeDiagram(
  call: AgentToolCall,
  workspace: string,
  scope: WriteScope | undefined,
): unknown {
  if (call.operation === 'formats') return { formats: diagramFormatRows() };
  if (call.operation === 'render') {
    const { format, content, nodes, edges, groups } = renderRequest(call.arguments);
    return { format: format.id, content, nodes, edges, groups };
  }
  if (call.operation === 'create') return createDiagram(call, workspace, scope);
  throw new Error(`Unsupported operation ${call.operation}`);
}

/**
 * The `workspace.diagram` toolkit. It exists only when the caller switched it on (`diagrams`),
 * because every offered definition is paid for on every turn. It grants nothing by itself.
 */
export function diagramToolkit(
  workspaceRoot: string,
  permissions: AgentPermissions,
  memory: WorkspaceMemory = {},
): AgentToolkit {
  const workspace = path.resolve(workspaceRoot);
  const operations = grantedOperations(permissions);
  // Guarded even with no scope configured, as the file tool is: `.git` is never written.
  const scope = createWriteScope(
    { scope: permissions.writeScope, deny: permissions.writeDeny },
    { alwaysGuard: true, onViolation: memory.onWriteScopeViolation },
  );
  return {
    definitions:
      operations.length === 0
        ? []
        : [
            {
              schemaVersion: '2.0',
              name: DIAGRAM_TOOL_NAME,
              version: '1.0.0',
              description: DIAGRAM_TOOL_DESCRIPTION,
              operations,
              riskClasses: ['inspect', 'workspace-write'],
              targetIds: ['target:workspace'],
              inputSchema: DIAGRAM_TOOL_INPUT_SCHEMA,
            },
          ],
    execute: (call, signal) => {
      signal?.throwIfAborted();
      return guardToolResult(executeDiagram(call, workspace, scope));
    },
    authorize: async (call) => {
      const category = DIAGRAM_TOOL_OPERATIONS[call.operation];
      if (call.toolName !== DIAGRAM_TOOL_NAME || category === undefined) return false;
      if (!permissions.allow.includes(category)) return false;
      return authorizeWithProtectedPaths(call, category, workspace, permissions);
    },
  };
}
