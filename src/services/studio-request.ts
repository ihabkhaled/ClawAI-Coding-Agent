import { RunLifecycleWatch } from './run-lifecycle-watch';
import { RuntimeUiProjector } from './runtime-ui-projection';

import type { StudioRequest, StudioRequestParts } from './studio-request.types';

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
  // Every exit below calls `finished` exactly once, so a run-end follows this.
  watch.started();
  try {
    signal.throwIfAborted();
    const threadId = await parts.thread();
    signal.throwIfAborted();
    await parts.studio.execute({
      prompt: request.prompt,
      ...(lease === undefined ? {} : { fileIds: lease.fileIds }),
      ...(request.readOnly === true ? { readOnly: true } : {}),
      threadId,
      requestId,
      ...(selection.provider === undefined ? {} : { provider: selection.provider }),
      ...(selection.model === undefined ? {} : { model: selection.model }),
      signal,
      onEvent: (event) => {
        watch.event(event);
        projector.project(event);
      },
      onApproval: (phase, effect) => {
        projector.approval(phase, effect);
      },
      onModelFallback: (info) => {
        watch.modelFallback(info);
        projector.modelFallback(info.from, info.to, info.reason);
      },
    });
  } catch (error: unknown) {
    watch.finished(true);
    await lease?.rollback();
    throw error;
  }
  watch.finished(false);
  lease?.accept();
  // Only the non-throwing path settles here: a thrown failure is already
  // reported, and cancelled, by the generation failure boundary.
  await projector.settle();
}
