/** The longest text of one suggested or saved note: "a short note", not a document. */
export const PROJECT_MEMORY_MAX_TEXT_CHARS = 500;

/** The most notes one workspace keeps. */
export const PROJECT_MEMORY_MAX_COUNT = 50;

/** The most bytes of project memory one workspace keeps. */
export const PROJECT_MEMORY_MAX_BYTES = 16 * 1024;

/** Where project memory lives under the state directory. */
export const PROJECT_MEMORY_DIRECTORY_NAME = 'project-memory';

/** The only source a suggestion may come from: the agent's own final answer. */
export const MEMORY_SUGGESTION_ALLOWED_SOURCE = 'final-answer';
