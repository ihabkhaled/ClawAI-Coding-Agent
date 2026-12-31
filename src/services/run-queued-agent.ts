import { contextualPrompt } from '../core/context-prompt';
import { outsideReadingField } from '../core/outside-reading';
import { namesRouterMode } from '../core/runtime/runtime-chat-route';
import { RUNTIME_START_CLIENT_INTENT_CHARACTERS } from '../core/runtime/runtime-chat-route.constants';
import { WEB_RESEARCH_ASKED_NOTE, WEB_TEXT_TOOL_NAME } from '../core/web-text.constants';

import { RunLifecycleWatch } from './run-lifecycle-watch';
import { runStudioRequest } from './studio-request';

import type { ResearchMode } from '../core/research-mode';
import type { QueuedAgentInput, QueuedAgentParts, QueuedAgentView } from './run-queued-agent.types';

/**
 * Runs one queued agent request, on whichever protocol it qualifies for.
 *
 * Lives outside the coordinator because it is a workflow, not coordination:
 * it decides which transport a request goes down and drives it to settlement.
 * The coordinator sits on a 500-line ceiling that every new command pushes
 * against, and this was the largest thing in it that was not coordination.
 *
 * Web research stays on Runtime V2: the server still researches only for a
 * read-only run (web text in a run that may write is a prompt injection risk),
 * so this run uses its own web tool, under the approvals in force. Only a chosen
 * search with no web tool to offer keeps the older path.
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
  const { researchMode } = queuedInput;
  const { protocolSelection, capabilityManifest } = parts.state.snapshot.runtime;
  const requiresLegacyPayload = choseSearch(researchMode) && !offersWebTool(capabilityManifest);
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
    {
      content: typed ?? queuedInput.content,
      selection: queuedInput.selection,
      attachments: queuedInput.attachments,
    },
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
      ...webFields(context.prompt, researchMode),
      request: queuedInput.content,
      ...(Object.keys(carriers).length === 0 ? {} : { carriers }),
      attachments: queuedInput.attachments ?? [],
      selection: queuedInput.selection,
      requestId,
      signal,
    },
  );
}

/** A search mode the person picked, as opposed to Off or Automatic. */
function choseSearch(mode: ResearchMode | undefined): boolean {
  return mode !== undefined && mode !== 'NONE' && mode !== 'AUTO';
}

/** The prompt and the web choice of the run; a picked search is also asked for in words. */
function webFields(
  prompt: string,
  researchMode: ResearchMode | undefined,
): { prompt: string; webMode?: ResearchMode } {
  if (researchMode === undefined) return { prompt };
  return {
    prompt: choseSearch(researchMode) ? [prompt, WEB_RESEARCH_ASKED_NOTE].join('\n\n') : prompt,
    webMode: researchMode,
  };
}

function offersWebTool(
  manifest: QueuedAgentParts['state']['snapshot']['runtime']['capabilityManifest'],
): boolean {
  return (
    manifest?.targets.some((target) => target.capabilities.includes(WEB_TEXT_TOOL_NAME)) ?? false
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
  {
    content,
    selection,
    attachments,
  }: Pick<QueuedAgentInput['queuedInput'], 'content' | 'selection'> & {
    readonly attachments: readonly unknown[] | undefined;
  },
  context: { workspaceContext: string } | undefined,
): {
  workspaceContext?: string;
  routingMode?: typeof selection.routingMode;
  clientIntent?: string;
  outsideReading?: true;
} {
  const { protocolSelection } = parts.state.snapshot.runtime;
  const fields =
    protocolSelection.mode === 'runtime-v2' ? protocolSelection.descriptor.startFields : undefined;
  const takesIntent = fields?.clientIntent === true;
  // This run may write, so only its attachments are read by the server.
  const reading =
    fields?.outsideReading === true
      ? outsideReadingField({
          typed: content,
          attachments,
          writes: true,
          permissionMode: parts.state.snapshot.permissionMode,
        })
      : {};
  return {
    ...reading,
    ...context,
    ...(namesRouterMode(selection.routingMode) ? { routingMode: selection.routingMode } : {}),
    // The server stores this as what the person typed, so a reopened chat shows that.
    ...(takesIntent
      ? { clientIntent: content.slice(0, RUNTIME_START_CLIENT_INTENT_CHARACTERS) }
      : {}),
  };
}
