/** Conversations remembered as already offered compaction; older marks are forgotten first. */
export const MAX_RAISED_CONVERSATIONS = 256;
/** Inline compaction offers that may wait for an answer at once; the oldest is forgotten first. */
export const MAX_PENDING_COMPACTION_OFFERS = 16;
/**
 * Automatic compactions in a row, with no message from the user between them,
 * before the offer is asked instead. Each one starts a paid run.
 */
// invariant(safety): a chain of unattended paid runs must always end by asking a person.
export const MAX_AUTOMATIC_COMPACTIONS_IN_A_ROW = 3;
