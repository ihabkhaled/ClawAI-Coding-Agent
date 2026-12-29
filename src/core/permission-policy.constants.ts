import type { PermissionOperation } from './permission-policy.types';

/** What each gated write or command does, in the words a policy's `requireApproval` uses. */
export const OPERATION_EFFECTS: Partial<Readonly<Record<PermissionOperation, readonly string[]>>> =
  {
    commandExecution: ['local-mutation'],
    deleteFinalDiff: ['workspace-write', 'destructive'],
    externalFinalDiff: ['workspace-write'],
    finalDiff: ['workspace-write'],
    protectedFinalDiff: ['workspace-write'],
    sessionlessFinalDiff: ['workspace-write'],
    webTextFinalDiff: ['workspace-write'],
  };
