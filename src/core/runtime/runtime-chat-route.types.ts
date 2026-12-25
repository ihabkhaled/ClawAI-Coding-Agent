import type { RoutingMode } from '../configuration';
import type { ContextMode, WorkspaceReadiness } from '../context-mode';
import type { ResearchMode } from '../research-mode';
import type { CapabilityManifest } from './capability-manifest';
import type { RuntimeProtocolSelection } from './runtime-negotiation';

/** Why a chat turn stays on `POST /chat-messages` although the user asked for Runtime V2. */
export type RuntimeChatFallbackReason =
  | 'old-server'
  | 'research-mode'
  | 'chat-features'
  | 'context-mode'
  | 'router-mode'
  | 'no-read-tools'
  | 'prompt-empty'
  | 'prompt-too-long';

export interface RuntimeChatRouteInput {
  readonly protocol: RuntimeProtocolSelection;
  readonly manifest: Pick<CapabilityManifest, 'targets'> | undefined;
  readonly contextMode: ContextMode;
  /** What `smart` context would resolve to now; unknown counts as "there is context". */
  readonly readiness: WorkspaceReadiness | undefined;
  readonly researchMode: ResearchMode | undefined;
  readonly routingMode: RoutingMode;
  /** An edit command: it needs tools. */
  readonly writes?: boolean | undefined;
}
