import { MCP_MAX_DESCRIPTION_CHARACTERS } from '../core/mcp/mcp.constants';

import { CLAWAI_EMPTY_SCHEMA, CLAWAI_SCHEMA_MAX } from './clawai-connections.constants';

import type { AgentTool } from '../backend/clawai-connections-client.types';
import type { McpToolSummary } from '../core/mcp/mcp.types';
import type { ClawAiConnectionPorts } from './clawai-connections.types';

/** The schema as text for the model; one that is too long or cannot be written becomes a plain object. */
function schemaText(schema: Readonly<Record<string, unknown>>): string {
  try {
    const text = JSON.stringify(schema);
    return text.length <= CLAWAI_SCHEMA_MAX ? text : CLAWAI_EMPTY_SCHEMA;
  } catch {
    return CLAWAI_EMPTY_SCHEMA;
  }
}

/**
 * One tool for the model. The server's risk is written first so it reads next to the name and cannot be
 * hidden by a long description; the text itself was cleaned by the server and is cut again here.
 */
export function toToolSummary(
  tool: AgentTool,
  ports: Pick<ClawAiConnectionPorts, 'labels'>,
): McpToolSummary {
  const risk = ports.labels.risk(tool.riskLevel);
  const description = `[${risk}] ${tool.description}`.slice(0, MCP_MAX_DESCRIPTION_CHARACTERS);
  return { name: tool.name, description, inputSchema: schemaText(tool.inputSchema) };
}
