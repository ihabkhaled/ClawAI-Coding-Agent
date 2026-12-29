import { userProtectedPaths } from './feature-settings';
import { confirmSafeEdits } from './safe-edit-confirmation';
import { SafeEditService } from './safe-edit-service';
import { askingWithoutRun } from './web-text-session';

import type { ReadOutsideHistory } from '../core/outside-answer.types';
import type { DiffPreviewProvider } from '../views/diff-preview-provider';
import type { WorkspaceEditPort } from './safe-edit-service';
import type { SessionControlPort } from './session-control.types';
import type { VscodeRuntimeStudio } from './vscode-runtime-studio';

/**
 * The one reviewed-edit service of a window, and the same review surfaces lent
 * to the Runtime V2 file approval.
 */
export function coordinatorSafeEdits(
  adapter: WorkspaceEditPort,
  diffPreview: DiffPreviewProvider,
  sessionControls: SessionControlPort,
  studio: Pick<VscodeRuntimeStudio, 'backendTools' | 'editReview' | 'runs'>,
): SafeEditService & { readonly earlierOutsideText: ReadOutsideHistory } {
  const safeEdits = new SafeEditService(adapter, (previews, summary, session, signal) =>
    confirmSafeEdits(
      diffPreview,
      session ?? askingWithoutRun(sessionControls),
      previews,
      summary,
      signal,
      userProtectedPaths(),
    ),
  );
  studio.editReview.attach({
    edits: safeEdits,
    diff: diffPreview,
    requestOf: (runId) => studio.runs.inputOf(runId),
  });
  const earlierOutsideText: ReadOutsideHistory = (threadId, signal) =>
    studio.backendTools.outsideAnswers(threadId, signal);
  return Object.assign(safeEdits, { earlierOutsideText });
}
