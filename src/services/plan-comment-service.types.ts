import type { PlanCommentDraft } from '../core/plan-comment.types';

/** An open plan document; opaque outside the adapter that created it. */
export interface PlanDocumentHandle {
  dispose(): void;
}

/**
 * Opens a plan as a document the user can comment on and edit steps in.
 * Modeled on `WorkspaceEditPort` (`safe-edit-service.ts`): the port is the
 * seam between the pure logic in `../core/plan-comment` and whatever editor
 * API actually renders the document, so the former can be unit tested
 * without the latter.
 */
export interface PlanDocumentPort {
  /** Opens `markdown` (the plan, with its revision embedded) as an editable document. */
  open(markdown: string): Promise<PlanDocumentHandle>;
  /** The document's current text, including any edits the user made to its steps. */
  readEditedText(handle: PlanDocumentHandle): string;
  /** The comment threads the user left, anchored to the document's current lines. */
  readComments(handle: PlanDocumentHandle): readonly PlanCommentDraft[];
}
