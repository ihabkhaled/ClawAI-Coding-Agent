import { EFFECT_KINDS } from './policy-v2';

import type { PermissionOperation } from './permission-policy.types';

/**
 * The effect a policy can name for a change that removes a file. `confirmationOperation` in
 * `services/safe-edit-confirmation.ts` names every delete `deleteFinalDiff`; protected-file
 * and outside-folder writes keep naming this effect too, because asking is the safe side and
 * a written `destructive` question has covered them since 1.171.0.
 */
export const DELETE_EFFECT = 'destructive';

/**
 * Every effect a policy's `requireApproval` can name. A command is not analysed here, so it
 * is treated as able to do anything: understating it would let a written question be skipped.
 * Taken from the policy schema itself, so a new effect is honoured the day it is added.
 */
export const ANY_EFFECTS: readonly string[] = EFFECT_KINDS;

/** What each gated write or command does, in the words a policy's `requireApproval` uses. */
export const OPERATION_EFFECTS: Partial<Readonly<Record<PermissionOperation, readonly string[]>>> =
  {
    commandExecution: ANY_EFFECTS,
    deleteFinalDiff: ['workspace-write', 'destructive'],
    externalFinalDiff: ['workspace-write', DELETE_EFFECT],
    finalDiff: ['workspace-write'],
    protectedFinalDiff: ['workspace-write', DELETE_EFFECT],
    sessionlessFinalDiff: ['workspace-write'],
    webTextFinalDiff: ['workspace-write'],
  };
