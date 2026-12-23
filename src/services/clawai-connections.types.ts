import type {
  AgentConsentChoice,
  AgentInvokeBody,
  AgentInvokeResponse,
  AgentSource,
  AgentToolsView,
} from '../backend/clawai-connections-client.types';
import type { UserQuestionAnswer, UserQuestionInput } from '../core/user-question';

/** Every user-visible sentence of the session, so this part has no editor dependency and the editor supplies the words. */
export interface ClawAiConnectionLabels {
  notConnected(platform: string): string;
  unavailable(platform: string): string;
  noSuchTool(tool: string): string;
  declined(tool: string): string;
  consentUnavailable(tool: string): string;
  consentExpired(tool: string): string;
  failed(platform: string, code: string): string;
  risk(level: 'READ' | 'WRITE' | 'DESTRUCTIVE'): string;
  question: {
    header: string;
    text(platform: string, tool: string, risk: string, preview: string): string;
    allowOnce: string;
    allowChat: string;
    always: string;
    deny: string;
    allowOnceHelp: string;
    allowChatHelp: string;
    alwaysHelp: string;
    denyHelp: string;
  };
}

export interface ClawAiConnectionPorts {
  /** Reads the tool lists; undefined when signed out or the feature is hidden. */
  readonly tools: () => Promise<AgentToolsView | undefined>;
  readonly invoke: (body: AgentInvokeBody) => Promise<AgentInvokeResponse>;
  readonly decide: (
    requestId: string,
    choice: AgentConsentChoice,
    confirmDestructive: boolean,
  ) => Promise<void>;
  /** The existing approval card: one structured question, one answer. */
  readonly ask: (input: UserQuestionInput, signal?: AbortSignal) => Promise<UserQuestionAnswer>;
  readonly labels: ClawAiConnectionLabels;
  /** The chat the call belongs to, when known; without it "allow for this chat" is not offered. */
  readonly conversationId?: () => string | undefined;
  readonly newCallId?: () => string;
}

/** What a session needs to know about the platform it speaks for. */
export type ClawAiSourceRef = Pick<AgentSource, 'kind' | 'id' | 'slug'>;
