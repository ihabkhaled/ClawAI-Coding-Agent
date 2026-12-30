import { raceAbort } from '../core/abort-race';
import { RUN_STOP_GRACE_MS } from '../core/stop-grace.constants';

import { RunLifecycleWatch } from './run-lifecycle-watch';
import { withStudioAppApprovals } from './runtime-app-approvals';
import { RuntimeUiProjector } from './runtime-ui-projection';

import type { RuntimeStudioInput } from './runtime-studio.types';
import type { StudioRequest, StudioRequestParts } from './studio-request.types';

function announce(parts: StudioRequestParts, threadId: string): void {
  parts.answered?.(threadId);
}

/** What narrows the tools of this run. */
function runLimits({
  readOnly,
  noTools,
  webMode,
}: StudioRequest): Pick<RuntimeStudioInput, 'readOnly' | 'noTools' | 'webMode'> {
  return {
    ...(readOnly === true ? { readOnly } : {}),
    ...(noTools === true ? { noTools } : {}),
    ...(webMode === undefined ? {} : { webMode }),
  };
}

/**
 * Sends one request through Runtime V2 and shows it in the panel.
 *
 * Attachments are uploaded before the run starts, because the run start
 * carries the ids. The lease is the transaction: accepted only once the run
 * settles without throwing, rolled back otherwise, so a failed run leaves no
 * orphan upload.
 */
export async function runStudioRequest(
  parts: StudioRequestParts,
  request: StudioRequest,
): Promise<void> {
  const { attachments, requestId, selection, signal } = request;
  const lease =
    attachments.length === 0
      ? undefined
      : await parts.acquireAttachments(attachments, signal, requestId);
  const watch = new RunLifecycleWatch(parts.studio.hooks, signal);
  const projector = new RuntimeUiProjector(parts.view, parts.logger, requestId);
  let answeredThread = '';
  // Every exit below calls `finished` exactly once, so a run-end follows this.
  watch.started();
  try {
    signal.throwIfAborted();
    const threadId = await raceAbort(parts.thread(), signal);
    answeredThread = threadId;
    signal.throwIfAborted();
    const input: RuntimeStudioInput = {
      prompt: request.prompt,
      ...(request.request === undefined ? {} : { request: request.request }),
      ...(lease === undefined ? {} : { fileIds: lease.fileIds }),
      ...runLimits(request),
      ...(request.carriers === undefined ? {} : { carriers: request.carriers }),
      threadId,
      requestId,
      ...(selection.provider === undefined ? {} : { provider: selection.provider }),
      ...(selection.model === undefined ? {} : { model: selection.model }),
      signal,
      onEvent: (event) => {
        watch.event(event);
        projector.project(event);
      },
      onApproval: (phase, effect, callId) => {
        projector.approval(phase, effect, callId);
      },
      onToolDetail: (invocation, result) => {
        projector.toolDetail(invocation, result);
      },
      onToolDiff: (preview) => {
        projector.toolDiff(preview);
      },
      onModelFallback: (info) => {
        watch.modelFallback(info);
        projector.modelFallback(info.from, info.to, info.reason);
      },
    };
    // Cards appear only for a question the server sends, and only to a run that asked for them.
    await withStudioAppApprovals(parts.studio, input, (next) => parts.studio.execute(next));
  } catch (error: unknown) {
    watch.finished(true);
    // First: a hung rollback must not keep the card looking alive.
    await projector.settleStopped(signal);
    if (lease !== undefined) {
      await raceAbort(lease.rollback(), signal, RUN_STOP_GRACE_MS).catch((failure: unknown) => {
        parts.logger.error('Attachment rollback failed', failure);
      });
    }
    throw error;
  }
  watch.finished(false);
  lease?.accept();
  // Only the non-throwing path settles here: a thrown failure is already
  // reported by the generation failure boundary, which stays silent for a Stop.
  await projector.settleStopped(signal);
  await projector.settle();
  announce(parts, answeredThread);
}
