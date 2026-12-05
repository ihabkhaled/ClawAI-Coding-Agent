import { z } from 'zod';

import { mcpServerNameSchema } from '../core/mcp/mcp-config';
import { mcpServerFingerprint } from '../core/mcp/mcp-fingerprint';
import {
  MCP_EVICTED_RETENTION_MS,
  MCP_MAX_PENDING_APPROVALS,
  MCP_UNSHOWN_FINGERPRINT,
} from '../core/mcp/mcp-launch.constants';
import {
  MCP_CALL_TIMEOUT_MS,
  MCP_MAX_CALL_TIMEOUT_MS,
  MCP_TOOL_NAME,
} from '../core/mcp/mcp.constants';
import { redactText } from '../core/redaction';

import type { McpServerConfig } from '../core/mcp/mcp.types';
import type { ToolInvocation } from '../core/runtime/runtime-tool-contracts';
import type {
  RuntimeToolExecutionOutput,
  RuntimeToolExecutorPort,
} from '../services/runtime-tool-dispatcher';
import type { McpToolPort } from './mcp-tool-executor.types';

export { mcpToolDefinition } from '../core/mcp/mcp-tool-definition';

const toolsSchema = z.object({ server: mcpServerNameSchema }).strict();

const callSchema = z
  .object({
    server: mcpServerNameSchema,
    tool: z.string().min(1).max(200),
    arguments: z.record(z.string(), z.unknown()).default({}),
    timeoutMs: z.number().int().min(1_000).max(MCP_MAX_CALL_TIMEOUT_MS).optional(),
  })
  .strict();

const serverArgumentSchema = z.object({ server: mcpServerNameSchema }).loose();

/** The agent's single way onto every configured MCP server. */
export class McpToolExecutor implements RuntimeToolExecutorPort {
  /** Invocation id to the fingerprint of the server its approval card showed. */
  private readonly shown = new Map<string, string>();

  /**
   * Invocation id to when it was evicted from `shown` before `execute` ran:
   * refuse it, never fail open. Pruned by age (`MCP_EVICTED_RETENTION_MS`),
   * never by count, so a burst of approvals cannot push an entry out of here.
   */
  private readonly evicted = new Map<string, number>();

  constructor(
    private readonly mcp: McpToolPort,
    private readonly describe: (server: McpServerConfig) => string = (server) => server.name,
    private readonly unavailable: (reason: string) => string = (reason) => reason,
  ) {}

  /**
   * What the approval card must show for a `tools` or `call` invocation, and the
   * point the approval is bound to: `execute` refuses a server that differs.
   */
  async approvalDetail(invocation: ToolInvocation): Promise<string | undefined> {
    if (invocation.toolName !== MCP_TOOL_NAME || invocation.operation === 'servers') {
      return undefined;
    }
    const input = serverArgumentSchema.safeParse(invocation.arguments);
    if (!input.success) return undefined;
    try {
      const server = await this.mcp.server(input.data.server);
      this.remember(invocation.invocationId, mcpServerFingerprint(server));
      return this.describe(server);
    } catch (error: unknown) {
      this.remember(invocation.invocationId, MCP_UNSHOWN_FINGERPRINT);
      return this.unavailable(redactText(error instanceof Error ? error.message : String(error)));
    }
  }

  private remember(invocationId: string, fingerprint: string): void {
    this.evicted.delete(invocationId);
    this.shown.set(invocationId, fingerprint);
    const now = Date.now();
    for (const oldest of this.shown.keys()) {
      if (this.shown.size <= MCP_MAX_PENDING_APPROVALS) break;
      this.shown.delete(oldest);
      // Evicted while still unexecuted: `execute` must refuse it, not treat it as never approved.
      this.evicted.set(oldest, now);
    }
    for (const [staleId, evictedAt] of this.evicted) {
      if (now - evictedAt <= MCP_EVICTED_RETENTION_MS) break;
      this.evicted.delete(staleId);
    }
  }

  async execute(
    invocation: ToolInvocation,
    signal?: AbortSignal,
  ): Promise<RuntimeToolExecutionOutput> {
    if (invocation.toolName !== MCP_TOOL_NAME) throw new Error('Unknown MCP tool');
    if (invocation.operation === 'servers') {
      const report = await this.mcp.servers();
      return {
        structured: {
          servers: report.servers.map((server) => ({ ...server })),
          refused: report.refused.map((refusal) => ({ ...refusal })),
          errors: [...report.errors],
        },
      };
    }
    const approved = this.shown.get(invocation.invocationId);
    this.shown.delete(invocation.invocationId);
    if (approved === undefined && this.evicted.delete(invocation.invocationId)) {
      throw new Error('This approval was shown too long ago to still be trusted. Ask again.');
    }
    if (invocation.operation === 'tools') {
      const input = toolsSchema.parse(invocation.arguments);
      const tools = await this.mcp.tools(input.server, signal, approved);
      return {
        structured: {
          server: input.server,
          tools: tools.map((tool) => ({ ...tool })),
          untrusted: true,
        },
      };
    }
    if (invocation.operation !== 'call') throw new Error('Unknown MCP operation');
    const input = callSchema.parse(invocation.arguments);
    const result = await this.mcp.call(
      input.server,
      input.tool,
      input.arguments,
      input.timeoutMs ?? MCP_CALL_TIMEOUT_MS,
      signal,
      approved,
    );
    return {
      structured: {
        server: input.server,
        tool: input.tool,
        isError: result.isError,
        text: result.text,
        truncated: result.truncated,
        omittedParts: [...result.omittedParts],
        untrusted: true,
      },
    };
  }
}
