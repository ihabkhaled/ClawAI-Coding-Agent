import type { agentInvokeSchema, agentToolsSchema } from './clawai-connections-client.schema';
import type { z } from 'zod';

export type AgentToolsView = z.infer<typeof agentToolsSchema>;
export type AgentSource = AgentToolsView['sources'][number];
export type AgentTool = AgentSource['tools'][number];
export type AgentInvokeResponse = z.infer<typeof agentInvokeSchema>;

/** What the user picked on the consent question, in the server's words. */
export type AgentConsentChoice = 'ALLOW_ONCE' | 'ALLOW_CHAT' | 'ALWAYS_ALLOW' | 'DENY';

/** The body of `POST /plugins/invoke`: exactly one of `installId` and `serverId`. */
export interface AgentInvokeBody {
  readonly installId?: string;
  readonly serverId?: string;
  readonly toolName: string;
  readonly args: Readonly<Record<string, unknown>>;
  readonly callId: string;
  readonly surface: string;
  readonly conversationId?: string;
  /** Untrusted text may already be in the agent's context, so every write asks again. */
  readonly tainted: boolean;
  readonly consentRequestId?: string;
}
