import { protectedCallTargets } from '../core/protected-paths-call';
import { landingPaths, readSmallText } from '../infrastructure/protected-path-landing';

import { isApproved } from './permission-modes';

import type { ProtectedPathPorts } from '../core/protected-paths.types';
import type { AgentToolCall } from './agent-sdk.types';
import type { AgentApprovalRequest, AgentPermissions } from './workspace-toolkit.types';

function diskOf(workspace: string): ProtectedPathPorts {
  return {
    landing: (_rootKey, target) => landingPaths(workspace, target),
    readText: (_rootKey, target) => readSmallText(workspace, target),
  };
}

/**
 * Puts a granted call to the caller's approver, or runs it when there is none.
 *
 * The exception is a write to a protected file (`protected-paths.ts`): with
 * nobody to ask it is refused, and with someone to ask the request says which
 * files they are, so `permissionsForMode` asks about it in every mode.
 */
export async function authorizeWithProtectedPaths(
  call: AgentToolCall,
  category: AgentApprovalRequest['category'],
  workspace: string,
  permissions: AgentPermissions,
): Promise<boolean> {
  const reads = ['read', 'git', 'http'].includes(category);
  const protectedPaths = reads
    ? []
    : protectedCallTargets(call, permissions.protectedPaths ?? [], diskOf(workspace));
  if (permissions.approve === undefined) return protectedPaths.length === 0;
  // A deep copy, so nothing the callback does to its request changes what is executed.
  const request = { ...call, arguments: structuredClone(call.arguments), category };
  return isApproved(
    await permissions.approve(
      protectedPaths.length === 0 ? request : { ...request, protectedPaths },
    ),
  );
}
