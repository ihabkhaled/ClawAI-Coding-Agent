import { webText } from '../core/web-text';

import type { AgentRunSessionPort } from './agent-run-service.types';

/** For a write outside a run: the asking session, or undefined to keep the usual review. */
export function webTextReview(
  session: AgentRunSessionPort,
  threadId: string | undefined,
): AgentRunSessionPort | undefined {
  return webText.holds(threadId) ? askingForWebText(session, threadId) : undefined;
}

/** The same session, asking before a write once the conversation holds web text. */
export function askingForWebText(
  session: AgentRunSessionPort,
  threadId: string | undefined,
): AgentRunSessionPort {
  if (!webText.holds(threadId)) return session;
  return {
    isPlanMode: () => session.isPlanMode(),
    preparePrompt: (content) => session.preparePrompt(content),
    authorize: (operation, details, signal) =>
      session.authorize(
        operation === 'finalDiff' ? 'webTextFinalDiff' : operation,
        details,
        signal,
      ),
  };
}
