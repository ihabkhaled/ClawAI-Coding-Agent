import type { CollectedContext } from '../core/context-collector';
import type { ContextMode } from '../core/context-mode';
import type { ExtensionState } from '../core/extension-state';
import type { ResolvedModelSelection } from '../core/model-catalog';
import type { ChatService } from './chat-service';
import type { RuntimeChatPort } from './runtime-chat.types';
import type { SessionControlPort } from './session-control.types';

export interface ParticipantRuntimeParts {
  readonly runtime: RuntimeChatPort | undefined;
  readonly state: ExtensionState;
  readonly chat: Pick<ChatService, 'createThread'>;
}

export interface ParticipantRuntimeTurn {
  readonly content: string;
  readonly collected: CollectedContext;
  readonly contextMode: ContextMode;
  readonly requestId: string;
  readonly selection: ResolvedModelSelection;
  readonly session: Pick<SessionControlPort, 'preparePrompt'>;
  readonly signal: AbortSignal;
}
