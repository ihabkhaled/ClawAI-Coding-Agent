import type { AgentMode } from './agent-mode.types';

export type PermissionMode =
  | 'PLAN'
  | 'ASK'
  | 'AUTO_EDIT'
  | 'AUTONOMOUS_SCOPED'
  | 'ENTERPRISE_LOCKED'
  | 'BYPASS_PERMISSIONS'
  | 'EDIT_AUTOMATICALLY'
  | 'MANUAL';
export type PermissionOperation =
  | 'commandExecution'
  | 'deleteFinalDiff'
  | 'editGeneration'
  | 'externalFinalDiff'
  | 'finalDiff'
  | 'protectedFinalDiff'
  | 'sessionlessFinalDiff'
  | 'webTextFinalDiff'
  | 'workspaceContext';
export type PermissionOutcome = 'allow' | 'ask' | 'deny';
export type PermissionReason =
  | 'bypassPermissions'
  | 'commandReviewRequired'
  | 'deleteFinalDiffRequired'
  | 'finalDiffRequired'
  | 'externalFinalDiffRequired'
  | 'protectedFinalDiffRequired'
  | 'webTextFinalDiffRequired'
  | 'scopedAccess'
  | 'manualApproval'
  | 'planReadContext'
  | 'planReadOnly'
  | 'sensitivePath'
  | 'sessionApproval'
  | 'sessionlessFinalDiffRequired'
  | 'strictApproval'
  | 'workspaceUntrusted';

export interface PermissionInput {
  agentMode: AgentMode;
  operation: PermissionOperation;
  permissionMode: PermissionMode;
  sensitive: boolean;
  trusted: boolean;
  /** For `commandExecution`: the planned command lines. */
  commands?: readonly string[] | undefined;
}

export interface PermissionDecision {
  outcome: PermissionOutcome;
  reason: PermissionReason;
}
