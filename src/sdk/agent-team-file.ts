import { fileAgentPreset, resolveFileAgent } from '../core/file-agent';
import { redactText } from '../core/redaction';

import {
  TEAM_FILE_ALWAYS_ALLOWED,
  TEAM_FILE_MCP_PREFIX,
  TEAM_FILE_MCP_TOOL,
  TEAM_FILE_NAMES_SHOWN,
  TEAM_FILE_TOOL_ALIASES,
} from './agent-team-file.constants';
import { defaultCategories } from './agent-team-narrow';
import { TOOL_PERMISSION_ROWS } from './tool-permission-table.constants';
import { restrictToolkit } from './toolkit-compose';
import { AGENT_TOOL_OPERATIONS } from './workspace-toolkit.constants';

import type { FileAgentCatalog } from '../core/file-agent.types';
import type { AgentToolkit } from './agent-sdk.types';
import type { AppliedAgentFile } from './agent-team-file.types';
import type { SpawnRequest } from './agent-team-tool.types';
import type { AgentToolCategory } from './workspace-toolkit.types';

/** What the parent holds, as far as an agent file is concerned. */
interface FileParent {
  readonly allow: readonly AgentToolCategory[];
  /** The tools the parent itself was narrowed to by its own agent file. */
  readonly tools: readonly string[] | undefined;
}

/** The categories a tool's operations fall in, so a file's tool list can narrow the grant too. */
function categoriesOf(tool: string): readonly AgentToolCategory[] {
  if (tool === TEAM_FILE_MCP_TOOL || tool.startsWith(TEAM_FILE_MCP_PREFIX)) return ['mcp'];
  const operations = Object.hasOwn(AGENT_TOOL_OPERATIONS, tool)
    ? Object.values(AGENT_TOOL_OPERATIONS[tool] ?? {})
    : [];
  const rows = TOOL_PERMISSION_ROWS.filter((row) => row.tool === tool);
  return [...operations, ...rows.map((row) => row.category)];
}

function holdsTool(parent: FileParent, tool: string): boolean {
  if (parent.tools === undefined) return true;
  return parent.tools.some(
    (held) =>
      held === tool || (held === TEAM_FILE_MCP_TOOL && tool.startsWith(TEAM_FILE_MCP_PREFIX)),
  );
}

/** The request with only the categories its tools need: asked for or inherited, never added. */
function narrowedRequest(
  parent: FileParent,
  request: SpawnRequest,
  tools: readonly string[],
): SpawnRequest {
  const needed = new Set(tools.flatMap((tool) => categoriesOf(tool)));
  const base = request.tools ?? defaultCategories(parent.allow);
  return {
    ...request,
    tools: base.filter((category) => needed.has(category)),
    shell: needed.has('shell') ? request.shell : undefined,
  };
}

function unknownAgent(catalog: FileAgentCatalog, name: string): string {
  const known = catalog.agents.slice(0, TEAM_FILE_NAMES_SHOWN).map((agent) => agent.name);
  return `No agent file .clawai/agents/${name}.md in your workspace. ${
    known.length === 0
      ? 'There are none; spawn without "agent".'
      : `There are: ${known.join(', ')}.`
  }`;
}

/**
 * Applies the agent file a spawn names, or says why it cannot be honoured.
 *
 * The file is repository text, so it only narrows: the child gets the tools
 * that the file AND the parent's own list name, inside the categories the spawn
 * would have had without the file. A category that a child never inherits (the
 * network, the shell, ssh, contract) still has to be named by the spawn. A
 * `model` in the file is reported and not used, and a broken file refuses the
 * spawn rather than running the task without it.
 */
export function applyAgentFile(
  parent: FileParent,
  request: SpawnRequest,
  read: () => FileAgentCatalog,
): AppliedAgentFile | string {
  const name = request.agentFile;
  const untouched = { request, tools: parent.tools, instructions: undefined };
  if (name === undefined) return { ...untouched, ignoredTools: [], modelIgnored: false };
  const catalog = read();
  const found = resolveFileAgent(catalog, name);
  if (found.kind === 'absent') return unknownAgent(catalog, name);
  if (found.kind === 'refused') {
    return `The agent file "${name}" cannot be used: it, or .clawai/agents, is not valid. Tell the user; do not run the task without it.`;
  }
  const { agent } = found;
  const instructions = redactText(fileAgentPreset(agent).systemPrompt);
  const modelIgnored = agent.model !== undefined;
  if (agent.tools === undefined) {
    return { request, tools: parent.tools, instructions, ignoredTools: [], modelIgnored };
  }
  const wanted = [...new Set(agent.tools.map((tool) => TEAM_FILE_TOOL_ALIASES.get(tool) ?? tool))];
  const held = wanted.filter((tool) => holdsTool(parent, tool));
  const narrowed = narrowedRequest(parent, request, held);
  const granted = narrowed.tools ?? [];
  if (granted.length === 0 && narrowed.shell !== true) {
    return `The agent file "${name}" allows none of the tools this child would have, so it would have nothing to work with.`;
  }
  const usable = (tool: string): boolean =>
    held.includes(tool) &&
    categoriesOf(tool).some(
      (category) =>
        (granted.includes(category) || (category === 'shell' && narrowed.shell === true)) &&
        parent.allow.includes(category),
    );
  return {
    request: narrowed,
    tools: held,
    instructions,
    ignoredTools: wanted.filter((tool) => !usable(tool)),
    modelIgnored,
  };
}

/** The filter patterns of one tool; a call to an MCP tool answers to `mcp__server__tool` alone. */
function patternsOf(tool: string): readonly string[] {
  if (tool === TEAM_FILE_MCP_TOOL) return [`${TEAM_FILE_MCP_TOOL}.*`, `${TEAM_FILE_MCP_PREFIX}*`];
  return tool.startsWith(TEAM_FILE_MCP_PREFIX) ? [tool, `${TEAM_FILE_MCP_TOOL}.call`] : [tool];
}

/** The toolkit held to the tools an agent file left this agent, on every call and in what it is offered. */
export function withinAgentFile(
  toolkit: AgentToolkit,
  tools: readonly string[] | undefined,
): AgentToolkit {
  return tools === undefined
    ? toolkit
    : restrictToolkit(toolkit, {
        allow: [...tools.flatMap((tool) => patternsOf(tool)), ...TEAM_FILE_ALWAYS_ALLOWED],
      });
}
