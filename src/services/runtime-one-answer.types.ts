import type { RoutingMode } from '../core/configuration';
import type { RuntimeProtocolSelection } from '../core/runtime/runtime-negotiation';
import type { ToolInvocation } from '../core/runtime/runtime-tool-contracts';
import type { RuntimeEventStreamService } from './runtime-event-stream-service';
import type { RuntimeRunTransportPort } from './runtime-run-service.types';
import type { VscodeRuntimeStudio } from './vscode-runtime-studio';

export interface OneAnswerRequest {
  readonly threadId: string;
  readonly content: string;
  readonly routingMode: RoutingMode;
  readonly provider?: string;
  readonly model?: string;
}

/** The answer, or undefined when this question has to take the older path. */
export type OneAnswer = (
  request: OneAnswerRequest,
  signal?: AbortSignal,
) => Promise<string | undefined>;

export interface OneAnswerParts {
  readonly enabled: () => boolean;
  readonly protocol: () => RuntimeProtocolSelection;
  readonly transport: RuntimeRunTransportPort;
  readonly stream: Pick<RuntimeEventStreamService, 'follow'>;
  readonly epochs: () => ToolInvocation['epochs'];
}

export type OneAnswerStudio = Pick<
  VscodeRuntimeStudio,
  'epochs' | 'state' | 'stream' | 'transport'
>;
