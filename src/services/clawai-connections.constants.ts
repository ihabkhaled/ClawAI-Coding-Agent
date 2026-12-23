/** Every server the user's own ClawAI connections add is named with this prefix, then the platform's short name. */
export const CLAWAI_SERVER_PREFIX = 'clawai-';

/** The user setting that turns the feature on. Off until the user picks "Use my ClawAI connection". */
export const CLAWAI_CONNECTIONS_SETTING = 'connections.useClawAiAccount';

/** How long one answer of the tool list is reused, so a run does not ask the server on every list. */
export const CLAWAI_TOOLS_CACHE_MS = 30_000;

/** A tool's description is cut here, as `McpClient` cuts a server's. */
export const CLAWAI_DESCRIPTION_MAX = 1_000;
/** The part of a tool's JSON schema shown to the model; longer becomes a plain object schema. */
export const CLAWAI_SCHEMA_MAX = 4_000;
export const CLAWAI_EMPTY_SCHEMA = '{"type":"object"}';

/** The command that opens the page where a platform is connected, and the one that switches the feature on. */
export const CLAWAI_OPEN_CONNECTIONS_COMMAND = 'clawAI.connections.open';
export const CLAWAI_USE_CONNECTIONS_COMMAND = 'clawAI.connections.use';

/** Added where a tool's text was cut at the bound. */
export const CLAWAI_RESULT_CUT = '\n[truncated by ClawAI: the result exceeded its bound]';

/** Used until the server has said where connections are managed. */
export const CLAWAI_CONNECTIONS_FALLBACK_PATH = '/plugins/installed';
