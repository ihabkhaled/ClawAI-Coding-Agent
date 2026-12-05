/** A journal keeps the newest receipts; older ones are counted in `droppedApprovalReceipts`. */
export const MAX_APPROVAL_RECEIPTS_PER_RUN = 200;

/** How long the one-shot capability behind a user's approval stays usable. */
export const APPROVAL_CAPABILITY_TTL_MS = 120_000;

/**
 * How many approved-but-not-yet-consumed capabilities `RuntimePolicyV2Adapter`
 * remembers at once, mirroring `McpToolExecutor`'s `MCP_MAX_PENDING_APPROVALS`
 * for the same "approved, never consumed" lifecycle (a cancelled run, a tool
 * that errors before dispatch, a dropped invocation id).
 */
export const POLICY_MAX_PENDING_CAPABILITIES = 200;

/**
 * How long a capability pushed out by `POLICY_MAX_PENDING_CAPABILITIES` is
 * still refused rather than forgotten, mirroring `MCP_EVICTED_RETENTION_MS`.
 * Set to `APPROVAL_CAPABILITY_TTL_MS` itself, not the 24h `MCP_EVICTED_RETENTION_MS`:
 * the capability it tracks is only ever valid for that long anyway, so there is
 * no later point at which keeping the eviction record longer could still matter.
 */
export const POLICY_EVICTED_CAPABILITY_RETENTION_MS = APPROVAL_CAPABILITY_TTL_MS;

export const APPROVAL_RECEIPT_WRITE_FAILED_MESSAGE =
  'ClawAI could not write an approval receipt to the run journal. The decision was not changed.';
