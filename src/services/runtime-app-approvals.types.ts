import type { AgentConsentChoice } from '../backend/clawai-connections-client.types';
import type { UserQuestionAnswer, UserQuestionInput } from '../core/user-question';
import type { ClawAiConnectionLabels } from './clawai-connections.types';

/** One open permission question of a connected app, as the server describes it. */
export interface AppApprovalQuestion {
  readonly requestId: string;
  readonly appName: string;
  readonly toolName: string;
  readonly toolTitle: string;
  readonly riskLevel: 'READ' | 'WRITE' | 'DESTRUCTIVE';
  /** The server's redacted view of what the resumed call sends. */
  readonly argsPreview: string;
  readonly options: {
    readonly allowChat: boolean;
    readonly always: boolean;
    readonly alwaysNeedsConfirmation: boolean;
  };
}

/** The card and the server's consent route. The server decides; this side only shows and answers. */
export interface AppApprovalPorts {
  readonly ask: (input: UserQuestionInput, signal?: AbortSignal) => Promise<UserQuestionAnswer>;
  readonly decide: (
    requestId: string,
    choice: AgentConsentChoice,
    confirmDestructive: boolean,
  ) => Promise<void>;
  /** The conversation's open questions, for a run resumed after a reload. */
  readonly pending: (threadId: string) => Promise<readonly AppApprovalQuestion[]>;
  readonly labels: ClawAiConnectionLabels;
}
