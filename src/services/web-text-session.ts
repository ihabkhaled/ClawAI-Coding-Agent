import { webText } from '../core/web-text';

import type { ReadOutsideHistory } from '../core/outside-answer.types';
import type { AgentRunSessionPort } from './agent-run-service.types';
import type { SessionControlPort } from './session-control.types';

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

/** For a write no run asked for (a spec, a diagram, debug cleanup): it is put to the person. */
export function askingWithoutRun(session: SessionControlPort): SessionControlPort {
  return {
    isPlanMode: () => session.isPlanMode(),
    preparePrompt: (content) => session.preparePrompt(content),
    authorize: (operation, details, signal) =>
      session.authorize(
        operation === 'finalDiff' ? 'sessionlessFinalDiff' : operation,
        details,
        signal,
      ),
  };
}

/**
 * Reads what earlier answers were built from before a write. Outside text marks
 * the conversation; an unreadable history asks until the returned release runs.
 */
export async function noteEarlierOutsideText(
  read: ReadOutsideHistory | undefined,
  threadId: string | undefined,
  signal?: AbortSignal,
): Promise<() => void> {
  const nothing = (): void => undefined;
  if (read === undefined || threadId === undefined || webText.holds(threadId)) return nothing;
  const history = await read(threadId, signal);
  if (history === true) webText.mark(threadId);
  return history === 'unknown' ? webText.hold(threadId) : nothing;
}
