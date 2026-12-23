import { isApproved } from './permission-modes';
import { guardToolResult } from './tool-result-guard';

import type { AgentToolkit } from './agent-sdk.types';
import type { OptInTool } from './opt-in-toolkit.types';
import type { AgentPermissions } from './workspace-toolkit.types';

/**
 * The toolkit of one opt-in network tool. The caller builds it only when the
 * operator switched the tool on; here the grant decides which operations are
 * offered, and every call is checked against it again on arrival. With no
 * approver, only the operations named in `runsUnasked` run.
 */
export function optInToolkit(tool: OptInTool, permissions: AgentPermissions): AgentToolkit {
  const operations = Object.entries(tool.operations)
    .filter(
      ([, category]) => permissions.offerRefused === true || permissions.allow.includes(category),
    )
    .map(([operation]) => operation);
  return {
    definitions:
      operations.length === 0
        ? []
        : [
            {
              schemaVersion: '2.0',
              name: tool.name,
              version: '1.0.0',
              description: tool.description,
              operations,
              riskClasses: ['network'],
              targetIds: ['target:workspace'],
              inputSchema: tool.inputSchema,
            },
          ],
    execute: async (call, signal) =>
      guardToolResult(await tool.execute(call.operation, call.arguments, signal)),
    authorize: async (call) => {
      const category = Object.hasOwn(tool.operations, call.operation)
        ? tool.operations[call.operation]
        : undefined;
      if (call.toolName !== tool.name || category === undefined) return false;
      if (!permissions.allow.includes(category)) return false;
      if (permissions.approve === undefined) return tool.runsUnasked.includes(call.operation);
      return isApproved(
        await permissions.approve({
          ...call,
          arguments: structuredClone(call.arguments),
          category,
        }),
      );
    },
  };
}
