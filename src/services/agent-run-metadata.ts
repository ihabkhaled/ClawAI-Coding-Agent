import { addTokenReceipts } from '../core/token-telemetry';

import type { CollectedContext } from '../core/context-collector';
import type { AgentRunChatPort, AgentRunResult } from './agent-run-service.types';

export function runMetadata(
  threadId: string | undefined,
  tokens: AgentRunResult['tokens'],
): Partial<Pick<AgentRunResult, 'threadId' | 'tokens'>> {
  return {
    ...(threadId === undefined ? {} : { threadId }),
    ...(tokens === undefined ? {} : { tokens }),
  };
}

export function combineTokens(
  first: AgentRunResult['tokens'],
  second: AgentRunResult['tokens'],
): AgentRunResult['tokens'] {
  if (first === undefined) {
    return second;
  }
  if (second === undefined) {
    return first;
  }
  // The second call sent the conversation again, so it alone fills the window.
  return { ...addTokenReceipts(first, second), context: second.context ?? second.total };
}

export function transportedContext(
  context: CollectedContext,
  response: Awaited<ReturnType<AgentRunChatPort['send']>>,
): CollectedContext {
  return response.contextReceipt === undefined
    ? context
    : { ...context, receipt: response.contextReceipt };
}
