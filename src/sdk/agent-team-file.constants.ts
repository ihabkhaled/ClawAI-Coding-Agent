import { AGENT_TEAM_TOOL_NAME } from './agent-team-tool.constants';

/** How many file-defined agents the tool names to the model; the rest still work by name. */
export const TEAM_FILE_NAMES_SHOWN = 20;

/** The MCP tool as an agent file names it, and the prefix of one server tool. */
export const TEAM_FILE_MCP_TOOL = 'runtime.mcp';
export const TEAM_FILE_MCP_PREFIX = 'mcp__';

/** The editor's tool names, as the SDK spells the same tools, so one file serves both. */
export const TEAM_FILE_TOOL_ALIASES: ReadonlyMap<string, string> = new Map([
  ['workspace.files', 'workspace.file'],
  ['workspace.browser', 'browser.page'],
  ['workspace.pull-request', 'workspace.pr'],
  ['workspace.process', 'process.watch'],
]);

/** A child can always message its team, whatever its file says; spawning still needs `agents`. */
export const TEAM_FILE_ALWAYS_ALLOWED: readonly string[] = [AGENT_TEAM_TOOL_NAME];
