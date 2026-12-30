import { clampToOrganizationFloor, organizationCeilingOf } from './organization-permission-floor';

import type { ApprovalBroker } from './approval-broker';
import type { PermissionMode } from './permission-policy.types';

/**
 * The mode an organization policy lets stand. A policy that is not known (not
 * loaded yet, unreadable, or never fetched) may forbid Bypass, so Bypass waits
 * as Ask until one is.
 */
export function modeUnderPolicy(mode: PermissionMode, organizationPolicy: unknown): PermissionMode {
  const known = typeof organizationPolicy === 'object' && organizationPolicy !== null;
  if (mode === 'BYPASS_PERMISSIONS' && !known) return 'ASK';
  return clampToOrganizationFloor(mode, organizationCeilingOf(organizationPolicy));
}

/** True while Bypass permissions is really in force: trusted workspace, a known policy with no ceiling. */
export function bypassActive(
  mode: PermissionMode,
  organizationPolicy: unknown,
  trusted: boolean,
): boolean {
  return trusted && modeUnderPolicy(mode, organizationPolicy) === 'BYPASS_PERMISSIONS';
}

/**
 * The second question a tool asks after the policy has allowed it (a commit, a
 * pull request, a database write). Bypass answers yes, except for an R4 card —
 * administrator elevation or a production database write — which always reaches
 * the person: owner decision of 30 December 2026, Bypass still asks before
 * destructive and administrator actions. The policy adapter's own cards do not
 * pass through here, so an organization's "ask" still reaches the person.
 */
export function bypassableApprovals(
  approvals: Pick<ApprovalBroker, 'request'>,
  active: () => boolean,
): Pick<ApprovalBroker, 'request'> {
  return {
    request: (input, signal, runId) =>
      signal?.aborted !== true && active() && input.effect?.risk !== 'R4'
        ? Promise.resolve(true)
        : approvals.request(input, signal, runId),
  };
}
