/** A journal keeps the newest receipts; older ones are counted in `droppedApprovalReceipts`. */
export const MAX_APPROVAL_RECEIPTS_PER_RUN = 200;

/** How long the one-shot capability behind a user's approval stays usable. */
export const APPROVAL_CAPABILITY_TTL_MS = 120_000;

export const APPROVAL_RECEIPT_WRITE_FAILED_MESSAGE =
  'ClawAI could not write an approval receipt to the run journal. The decision was not changed.';
