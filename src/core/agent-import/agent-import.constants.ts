/** Where the other agents keep what can be brought over. Each path is from that agent's own public documentation. */
export const CLAUDE_SKILLS_DIRECTORY = '.claude/skills';
export const CLAUDE_COMMANDS_DIRECTORY = '.claude/commands';
export const CLAUDE_AGENTS_DIRECTORY = '.claude/agents';
export const CLAUDE_MCP_FILE = '.mcp.json';
export const CLAUDE_SETTINGS_FILES: readonly string[] = [
  '.claude/settings.json',
  '.claude/settings.local.json',
];
export const GEMINI_COMMANDS_DIRECTORY = '.gemini/commands';

/** Where the imported files are written, relative to the project (or the user's skills folder). */
export const CLAWAI_DIRECTORY = '.clawai';
export const IMPORT_MCP_FILE = '.clawai/mcp.json';
export const IMPORT_RENAME_SUFFIX = '-imported';

/**
 * Files other agents keep that ClawAI already reads where they are. They are
 * listed so a person knows nothing has to be imported for them.
 */
export const READ_IN_PLACE_FILES: readonly string[] = [
  'CLAUDE.md',
  'AGENTS.md',
  'GEMINI.md',
  '.cursorrules',
  '.cursor/rules',
  '.clinerules',
  '.windsurf/rules',
  '.github/copilot-instructions.md',
  '.github/instructions',
];

/** Bounds. A file over its bound is skipped, never cut. */
// invariant(security): bounded reads; a hostile folder cannot make the import read without end.
export const IMPORT_MAX_FILE_BYTES = 64 * 1024;
export const IMPORT_MAX_FILES_PER_DIRECTORY = 100;
export const IMPORT_MAX_MCP_BYTES = 128_000;
export const IMPORT_MAX_MCP_SERVERS = 32;
export const IMPORT_PREVIEW_CHARACTERS = 400;
export const IMPORT_MAX_AGENT_BODY_CHARACTERS = 20_000;
export const IMPORT_MAX_DESCRIPTION_CHARACTERS = 2_000;

/** A variable or header with one of these words in its name carries a secret. */
export const SECRET_NAME_PATTERN =
  /(?:key|token|secret|passw|credential|auth|cookie|bearer|session|private|signature)/iu;

/** A value that looks like a secret whatever it is called. */
export const SECRET_VALUE_PATTERNS: readonly RegExp[] = [
  /^(?:sk|pk|rk)-[A-Za-z0-9_-]{16,}$/u,
  /^(?:gh[pous]_|github_pat_|xox[a-z]-|glpat-)[A-Za-z0-9_-]{16,}$/u,
  /^(?:AKIA|ASIA)[A-Z0-9]{12,}$/u,
  /^AIza[A-Za-z0-9_-]{30,}$/u,
  /^(?:Bearer|Basic)\s+\S+/iu,
  /^eyJ[A-Za-z0-9_-]{10,}\./u,
];

/** A long opaque word with no meaning of its own: a value, not a package name. */
export const OPAQUE_VALUE_PATTERN = /^[A-Za-z0-9+/=_-]{32,}$/u;

/** Headers that always carry a credential. */
export const CREDENTIAL_HEADER_PATTERN = /^(?:authorization|proxy-authorization|cookie)$/iu;

/** Instructions that run a command or read a file when a Gemini or Claude command is used. */
export const SHELL_INJECTION_PATTERN = /!\{|@\{|^!`|\s!`[^`]+`/mu;
