import { TEAM_FILE_NAMES_SHOWN } from './agent-team-file.constants';
import { AGENT_TEAM_TOOL_INPUT_SCHEMA } from './agent-team-tool.constants';

import type { FileAgentCatalog } from '../core/file-agent.types';
import type { AgentToolCategory } from './workspace-toolkit.types';

/** Categories only some runs hold, so only those runs are told a child can be given them. */
const RARE: readonly AgentToolCategory[] = ['ssh', 'contract'];

/**
 * The `agent.team` schema for this run. It is the fixed one unless the agent
 * holds `ssh` or `contract`, or the workspace defines agents in files: then the
 * extra choices are added. Only validated names are shown, never the files'
 * own descriptions, which are repository text.
 */
export function teamInputSchema(
  grants: readonly AgentToolCategory[],
  catalog: FileAgentCatalog,
): Readonly<Record<string, unknown>> {
  const { properties } = AGENT_TEAM_TOOL_INPUT_SCHEMA;
  const held = RARE.filter((category) => grants.includes(category));
  const names = catalog.agents.slice(0, TEAM_FILE_NAMES_SHOWN).map((agent) => agent.name);
  if (held.length === 0 && names.length === 0) return AGENT_TEAM_TOOL_INPUT_SCHEMA;
  return {
    ...AGENT_TEAM_TOOL_INPUT_SCHEMA,
    properties: {
      ...properties,
      tools: {
        ...properties.tools,
        items: { type: 'string', enum: [...properties.tools.items.enum, ...held] },
      },
      ...(names.length === 0
        ? {}
        : {
            agent: {
              type: 'string',
              description: `spawn: run the child as an agent file of this project (it only narrows). Names: ${names.join(', ')}.`,
            },
          }),
    },
  };
}
