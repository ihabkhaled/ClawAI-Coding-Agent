/**
 * The keys of a stored answer that say text from outside went into it, as
 * chat-service writes them (`PLUGIN_OUTSIDE_TEXT_KEYS`), plus the media tools.
 */
export const OUTSIDE_ANSWER_KEYS: readonly string[] = [
  'pluginCalls',
  'researchTranscript',
  'citations',
  'vendorTools',
  'mediaGenerations',
  'outsideTextUsed',
];

/** Messages per page: the most the server returns. */
export const OUTSIDE_ANSWER_READ_LIMIT = 100;

// invariant(protocol): bounds one history read; a longer thread counts as not seen.
export const OUTSIDE_ANSWER_READ_PAGES = 30;
