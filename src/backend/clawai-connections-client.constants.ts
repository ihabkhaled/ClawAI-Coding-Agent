/** Server routes (under /api/v1) the coding agent uses to reach the user's own ClawAI connections. */
export const AGENT_TOOLS_PATH = '/plugins/agent-tools';
export const AGENT_INVOKE_PATH = '/plugins/invoke';
export const AGENT_CONSENT_PATH = '/plugins/consent-requests';

/** The `surface` the server writes in its audit row; lower case, as the server's pattern demands. */
export const AGENT_SURFACE = 'vscode';
/** A call id starts with this and then a random id: 8 to 100 characters of `[A-Za-z0-9_.:-]`. */
export const AGENT_CALL_ID_PREFIX = 'vsc-';

/** The tool lists are read again after this long, or at once after a connection changes. */
export const AGENT_TOOLS_CACHE_MS = 30_000;
/** One question, one answer, one repeat: a second consent card for the same call is refused. */
export const AGENT_MAX_CONSENT_ROUNDS = 1;
/** How long the user is given to answer the server's consent question; the server's own limit is 120 s. */
export const AGENT_CONSENT_WAIT_MS = 120_000;
