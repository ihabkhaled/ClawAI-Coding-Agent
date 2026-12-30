export const WEB_TEXT_STORE_KEY = 'clawAI.webTextConversations';

// invariant(memory): bounds what one workspace keeps; the oldest mark is dropped first.
export const WEB_TEXT_KEPT_IDS = 5_000;

// invariant(memory): summaries of marked conversations still on their way to a new one.
export const WEB_TEXT_CARRIED_SUMMARIES = 20;

/** Stream events that say the server itself searched, read a link or ran a tool. */
export const WEB_TEXT_EVENT_PREFIXES: readonly string[] = [
  'RESEARCH_',
  'TOOL_STARTED',
  'TOOL_COMPLETED',
  'PLUGIN_',
  'SEARCH_CONTINUATION',
];

/** The agent's own web tool. Every one of its operations returns page or search text. */
export const WEB_TEXT_TOOL_NAME = 'workspace.web';

/** Added to a run's prompt when the person picked a search mode rather than Automatic. */
export const WEB_RESEARCH_ASKED_NOTE =
  'The user turned web research on for this request: use workspace.web before you answer, and say so if it could not be used.';
