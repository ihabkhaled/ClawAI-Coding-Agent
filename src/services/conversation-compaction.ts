import { resolveModelSelection } from '../core/model-catalog';
import { webText } from '../core/web-text';

import { backendOutsideAnswers } from './backend-outside-answers';
import { streamedAnswer } from './streamed-answer';

import type { BackendClient } from '../backend/backend-client';
import type { ChatThread } from '../backend/contracts';
import type { ModelCatalogEntry } from '../core/model-catalog';
import type { RunAgentInput } from './agent-coordinator.types';
import type { RuntimeConfiguration } from './configuration-service';
import type { LifecycleEventPort } from './lifecycle-hook.types';
import type { OneAnswer } from './runtime-one-answer.types';

/** Who hears that a conversation is about to be compacted, and where its size is read. */
export interface CompactionAnnouncement {
  readonly hooks: LifecycleEventPort;
  readonly history: readonly ChatThread[];
}

/**
 * Runs the `before-compaction` hooks and waits for them, so one can save a copy
 * first. They are advisory: nothing they do stops the summary.
 */
async function announceCompaction(
  announcement: CompactionAnnouncement,
  threadId: string,
): Promise<void> {
  const messageCount = announcement.history.find(({ id }) => id === threadId)?._count?.messages;
  await announcement.hooks
    .emit({
      event: 'before-compaction',
      ...(messageCount === undefined ? {} : { messageCount }),
    })
    .catch(() => undefined);
}

/**
 * Asks the conversation's own model to summarize it.
 *
 * Sent into the thread being summarized, with the same routing the
 * conversation has been using. A different model would be summarizing a
 * conversation it never saw, and a side thread would hide from the user what
 * was written on their behalf. This is the last thing that happens in the old
 * conversation, and it is visible there.
 */
export async function summarizeThread(
  backend: BackendClient,
  configuration: RuntimeConfiguration,
  catalog: ModelCatalogEntry[],
  threadId: string,
  instruction: string,
  announcement?: CompactionAnnouncement,
  onRuntime?: OneAnswer,
): Promise<string> {
  if (announcement !== undefined) await announceCompaction(announcement, threadId);
  const selection = resolveModelSelection(
    configuration.routingMode,
    configuration.routingMode === 'MANUAL_MODEL' ? configuration.selectedModel : 'AUTO',
    catalog,
  );
  const request = {
    threadId,
    content: instruction,
    routingMode: selection.routingMode,
    ...(selection.provider === undefined ? {} : { provider: selection.provider }),
    ...(selection.model === undefined ? {} : { model: selection.model }),
  };
  const summary = await streamedAnswer(backend, request, undefined, onRuntime);
  // An answer the server built from apps or the web marks nothing here until it is read back.
  const history = webText.holds(threadId) || (await backendOutsideAnswers(() => backend)(threadId));
  if (history === true) webText.mark(threadId);
  // An unread history leaves this conversation unmarked, but its summary is still carried as suspect.
  if (history !== false) webText.carry(summary);
  return summary;
}

/**
 * Opens a fresh conversation and sends the summary as its first message.
 *
 * A new conversation rather than a rewritten one: the original keeps every word
 * and stays in history. Compaction that destroyed the thing it compacted would
 * be a feature people are afraid to use.
 */
export async function continueInNewConversation(
  coordinator: {
    runAgent(input: RunAgentInput): Promise<void>;
    openChat(): Promise<string | undefined>;
  },
  seed: string,
): Promise<void> {
  const sessionId = await coordinator.openChat();
  await coordinator.runAgent({
    content: seed,
    contextMode: 'none',
    ...(sessionId === undefined ? {} : { sessionId }),
  });
}
