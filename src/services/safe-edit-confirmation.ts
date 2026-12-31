import { protectedCallTargets } from '../core/protected-paths-call';

import type { PermissionOperation } from '../core/permission-policy.types';
import type { PreviewEdits } from '../core/preview-edits';
import type { EditConfirmation, EditPreview } from './safe-edit-service';
import type { SessionControlPort } from './session-control.types';

function editOperation(preview: EditPreview): string {
  if (preview.after === null) return 'delete';
  return preview.before === null ? 'create' : 'update';
}

/** Whether a change writes a file that always needs the person's answer, whatever the mode. */
function touchesProtectedFile(preview: EditPreview, additions: readonly string[]): boolean {
  if (preview.protectedTarget !== undefined) return true;
  const { path, before, after } = preview;
  const call = {
    toolName: 'workspace.files',
    operation: editOperation(preview),
    arguments: { path, content: after },
  };
  const targets = protectedCallTargets(call, additions, { readText: () => before ?? undefined });
  return targets.length > 0;
}

function confirmationOperation(
  previews: readonly EditPreview[],
  additions: readonly string[],
): PermissionOperation {
  // A delete is named first, whatever else the file is: it is asked about even under Bypass.
  if (previews.some((preview) => preview.after === null)) return 'deleteFinalDiff';
  if (previews.some((preview) => preview.rootKey !== undefined)) return 'externalFinalDiff';
  if (previews.some((preview) => touchesProtectedFile(preview, additions))) {
    return 'protectedFinalDiff';
  }
  return 'finalDiff';
}

export interface DiffPreviewPort {
  stage(previews: EditPreview[]): string;
  /** What the reviewer left in the preview. Absent on a preview that cannot be edited. */
  edits?(previewId?: string): PreviewEdits;
}

export async function confirmSafeEdits(
  diffPreview: DiffPreviewPort,
  session: SessionControlPort,
  previews: EditPreview[],
  summary: string,
  signal?: AbortSignal,
  /** The user's own additions to the protected list. They can only add. */
  protectedPaths: readonly string[] = [],
): Promise<EditConfirmation> {
  const previewId = diffPreview.stage(previews);
  const details = [
    summary,
    ...previews.map((preview) =>
      preview.rootKey === undefined ? preview.path : `${preview.rootKey}/${preview.path}`,
    ),
  ];
  const operation = confirmationOperation(previews, protectedPaths);
  const approved =
    signal === undefined
      ? await session.authorize(operation, details)
      : await session.authorize(operation, details, signal);
  return {
    approved,
    previewId,
    // Read after the decision, not before: the corrections that count are the
    // ones standing when the user approved, not the ones typed along the way.
    ...(approved && diffPreview.edits !== undefined ? { edits: diffPreview.edits(previewId) } : {}),
  };
}
