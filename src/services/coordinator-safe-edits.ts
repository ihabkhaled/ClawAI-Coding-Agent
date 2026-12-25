import { userProtectedPaths } from './feature-settings';
import { confirmSafeEdits } from './safe-edit-confirmation';
import { SafeEditService } from './safe-edit-service';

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
  studio: Pick<VscodeRuntimeStudio, 'editReview' | 'runs'>,
): SafeEditService {
  const safeEdits = new SafeEditService(adapter, (previews, summary, session, signal) =>
    confirmSafeEdits(
      diffPreview,
      session ?? sessionControls,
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
  return safeEdits;
}
