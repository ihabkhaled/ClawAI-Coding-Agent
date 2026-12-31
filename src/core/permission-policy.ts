import { isDestructiveScript } from './destructive-command';

import type { PermissionDecision, PermissionInput } from './permission-policy.types';

function effectiveMode(mode: PermissionInput['permissionMode']): PermissionInput['permissionMode'] {
  if (mode === 'EDIT_AUTOMATICALLY') return 'AUTO_EDIT';
  if (mode === 'MANUAL') return 'ASK';
  return mode;
}

function finalDiffDecision(input: PermissionInput): PermissionDecision | undefined {
  if (input.operation === 'externalFinalDiff') {
    return { outcome: 'ask', reason: 'externalFinalDiffRequired' };
  }
  // Files that can run code later, or change the agent's own limits: asked in every mode.
  if (input.operation === 'protectedFinalDiff') {
    return { outcome: 'ask', reason: 'protectedFinalDiffRequired' };
  }
  // Web text can carry instructions, so the write it led to is asked in every mode.
  if (input.operation === 'webTextFinalDiff') {
    return { outcome: 'ask', reason: 'webTextFinalDiffRequired' };
  }
  // Removing a file is never routine work.
  if (input.operation === 'deleteFinalDiff') {
    return { outcome: 'ask', reason: 'deleteFinalDiffRequired' };
  }
  // A write no run asked for has no conversation to check for web text: it is asked.
  if (input.operation === 'sessionlessFinalDiff') {
    return { outcome: 'ask', reason: 'sessionlessFinalDiffRequired' };
  }
  if (input.operation !== 'finalDiff') return undefined;
  const mode = effectiveMode(input.permissionMode);
  if (mode === 'AUTONOMOUS_SCOPED') return { outcome: 'allow', reason: 'scopedAccess' };
  return mode === 'AUTO_EDIT'
    ? { outcome: 'allow', reason: 'sessionApproval' }
    : { outcome: 'ask', reason: 'finalDiffRequired' };
}

/**
 * What each selected mode says once the guards above have passed.
 *
 * Strict asks every time with its own reason, so the caller never remembers an
 * earlier answer for it; Ask asks; Auto Edit pre-approves routine work;
 * Plan allows only read-only workspace context; Autonomous Scoped works inside
 * the workspace without asking (commands and external output still ask above).
 */
function modeOutcome(
  mode: PermissionInput['permissionMode'],
  input: PermissionInput,
): PermissionDecision {
  if (mode === 'ENTERPRISE_LOCKED') return { outcome: 'ask', reason: 'strictApproval' };
  if (mode === 'ASK') return { outcome: 'ask', reason: 'manualApproval' };
  if (mode === 'AUTO_EDIT') return { outcome: 'allow', reason: 'sessionApproval' };
  if (mode === 'PLAN') {
    return input.operation === 'workspaceContext' && input.trusted
      ? { outcome: 'allow', reason: 'planReadContext' }
      : { outcome: 'deny', reason: 'planReadOnly' };
  }
  return { outcome: 'allow', reason: 'scopedAccess' };
}

/**
 * A planned command line carries its purpose (`purpose: command`), and either may hold a
 * colon, so the line and every part after a colon are read.
 */
function destroys(line: string): boolean {
  const parts = line.split(': ');
  return parts.some((_, index) => isDestructiveScript(parts.slice(index).join(': ')));
}

/** A delete still reaches the person under Bypass (owner decision, 30 December 2026). */
function bypassAnswers(mode: PermissionInput['permissionMode'], input: PermissionInput): boolean {
  if (mode !== 'BYPASS_PERMISSIONS' || input.operation === 'deleteFinalDiff') return false;
  return input.operation !== 'commandExecution' || input.commands?.some(destroys) !== true;
}

export function decidePermission(input: PermissionInput): PermissionDecision {
  const mode = effectiveMode(input.permissionMode);
  if (input.sensitive) {
    return { outcome: 'deny', reason: 'sensitivePath' };
  }
  if (!input.trusted && input.operation !== 'workspaceContext') {
    return { outcome: 'deny', reason: 'workspaceUntrusted' };
  }
  // The Plan agent runs nothing and writes nothing, whatever the approval mode.
  if (input.agentMode === 'PLAN' && input.operation !== 'workspaceContext') {
    return { outcome: 'deny', reason: 'planReadOnly' };
  }
  // After the secret-path, trust and Plan guards: bypass answers every other question.
  if (bypassAnswers(mode, input)) return { outcome: 'allow', reason: 'bypassPermissions' };
  // The Plan approval mode changes nothing: not even a change the person could approve.
  const diffDecision = mode === 'PLAN' ? undefined : finalDiffDecision(input);
  if (diffDecision !== undefined) return diffDecision;
  if (mode === 'ENTERPRISE_LOCKED' || mode === 'PLAN') return modeOutcome(mode, input);
  if (input.operation === 'commandExecution') {
    return { outcome: 'ask', reason: 'commandReviewRequired' };
  }
  return modeOutcome(mode, input);
}
