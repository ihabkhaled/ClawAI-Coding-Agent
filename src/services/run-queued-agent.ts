import { contextualPrompt } from '../core/context-prompt';
import { namesRouterMode } from '../core/runtime/runtime-chat-route';
import { RUNTIME_START_CLIENT_INTENT_CHARACTERS } from '../core/runtime/runtime-chat-route.constants';

import { RunLifecycleWatch } from './run-lifecycle-watch';
import { runStudioRequest } from './studio-request';

import type { QueuedAgentInput, QueuedAgentParts, QueuedAgentView } from './run-queued-agent.types';

/**
 * Runs one queued agent request, on whichever protocol it qualifies for.
 *
 * Lives outside the coordinator because it is a workflow, not coordination:
 * it decides which transport a request goes down and drives it to settlement.
 * The coordinator sits on a 500-line ceiling that every new command pushes
 * against, and this was the largest thing in it that was not coordination.
 *
 * Research mode forces the legacy path. The server researches only for a
 * read-only run, because web text in a run that may write is a prompt injection
 * risk, and this run may write.
 *
 * Attachments used to do the same, and no longer do. The run start now carries
 * `fileIds`, so a dropped file reaches the model without costing the user the
 * agent — which is what a legacy fallback cost them, quietly, every time.
 */
export async function runQueuedAgent(
  parts: QueuedAgentParts,
  view: QueuedAgentView,
  input: QueuedAgentInput,
): Promise<void> {
  const { queuedInput, typed, requestId, signal } = input;
  const requiresLegacyPayload =
    queuedInput.researchMode !== undefined && queuedInput.researchMode !== 'NONE';
  const { protocolSelection } = parts.state.snapshot.runtime;
  const { routingMode } = queuedInput.selection;
  const routed = namesRouterMode(routingMode);
  if (
    protocolSelection.mode !== 'runtime-v2' ||
    requiresLegacyPayload ||
    // Without the field the start is routed as AUTO; the older path keeps the mode.
    (routed && protocolSelection.descriptor.startFields?.routingMode !== true)
  ) {
    const watch = new RunLifecycleWatch(parts.studio.hooks, signal);
    watch.started();
    try {
      await parts.workflows.execute(queuedInput, signal, requestId);
    } catch (error: unknown) {
      watch.finished(true);
      throw error;
    }
    watch.finished(false);
    return;
  }
  const context = explicitContext(parts, queuedInput);
  const carriers = startCarriers(
    parts,
    { content: typed ?? queuedInput.content, selection: queuedInput.selection },
    context.carriers,
  );
  await runStudioRequest(
    {
      ...view,
      studio: parts.studio,
      acquireAttachments: (attachments, requestSignal, id) =>
        parts.workflows.acquireAttachments(attachments, requestSignal, id),
      thread: () => parts.workflows.runtimeThread(queuedInput, requestId),
    },
    {
      prompt: context.prompt,
      request: queuedInput.content,
      ...(Object.keys(carriers).length === 0 ? {} : { carriers }),
      attachments: queuedInput.attachments ?? [],
      selection: queuedInput.selection,
      requestId,
      signal,
    },
  );
}

/** The selection or file the person chose, beside the prompt when the server takes it there. */
function explicitContext(
  parts: QueuedAgentParts,
  { content, collected }: QueuedAgentInput['queuedInput'],
): { prompt: string; carriers?: { workspaceContext: string } } {
  if (collected === undefined || collected.files.length === 0) return { prompt: content };
  const { protocolSelection } = parts.state.snapshot.runtime;
  if (
    protocolSelection.mode !== 'runtime-v2' ||
    protocolSelection.descriptor.startFields?.workspaceContext !== true
  ) {
    return { prompt: contextualPrompt(content, collected.files, collected.receipt).content };
  }
  const block = contextualPrompt('', collected.files, collected.receipt).content.trim();
  return { prompt: content, carriers: { workspaceContext: block } };
}

function startCarriers(
  parts: QueuedAgentParts,
  { content, selection }: Pick<QueuedAgentInput['queuedInput'], 'content' | 'selection'>,
  context: { workspaceContext: string } | undefined,
): {
  workspaceContext?: string;
  routingMode?: typeof selection.routingMode;
  clientIntent?: string;
} {
  const { protocolSelection } = parts.state.snapshot.runtime;
  const takesIntent =
    protocolSelection.mode === 'runtime-v2' &&
    protocolSelection.descriptor.startFields?.clientIntent === true;
  return {
    ...context,
    ...(namesRouterMode(selection.routingMode) ? { routingMode: selection.routingMode } : {}),
    // The server stores this as what the person typed, so a reopened chat shows that.
    ...(takesIntent
      ? { clientIntent: content.slice(0, RUNTIME_START_CLIENT_INTENT_CHARACTERS) }
      : {}),
  };
}
