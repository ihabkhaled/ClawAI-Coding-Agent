import { alignLineEndings } from '../core/edit-hunks';
import { settleReview } from '../core/edit-review';
import { applyPreviewEdits, type PreviewEdits } from '../core/preview-edits';

import type { ReviewChange } from '../core/edit-hunks.types';
import type { EditPlan } from '../core/edit-plan';
import type { EditReview } from './safe-edit-service';

/** A plan and the review of exactly that plan, file by file. */
export interface ReviewedPlan {
  readonly plan: EditPlan;
  readonly review: EditReview;
}

function withContents(reviewed: ReviewedPlan, contents: ReadonlyMap<number, string>): ReviewedPlan {
  return {
    plan: {
      ...reviewed.plan,
      files: reviewed.plan.files.map((file, index) => {
        const content = contents.get(index);
        return content === undefined ? file : { ...file, content };
      }),
    },
    review: {
      ...reviewed.review,
      previews: reviewed.review.previews.map((preview, index) => {
        const after = contents.get(index);
        return after === undefined ? preview : { ...preview, after };
      }),
    },
  };
}

/** Puts each proposal in its file's own line endings, so review, write and undo see one text. */
export function alignReviewedPlan(plan: EditPlan, review: EditReview): ReviewedPlan {
  const aligned = new Map<number, string>();
  for (const [index, preview] of review.previews.entries()) {
    const content = plan.files[index]?.content;
    if (preview.before === null || content === undefined || content !== preview.after) continue;
    const text = alignLineEndings(preview.before, content);
    if (text !== content) aligned.set(index, text);
  }
  const reviewed = { plan, review };
  return aligned.size === 0 ? reviewed : withContents(reviewed, aligned);
}

function correctionsOf(reviewed: ReviewedPlan, edits: PreviewEdits): Map<number, string> {
  const corrections = new Map<number, string>();
  for (const [index, file] of applyPreviewEdits(reviewed.plan, edits).files.entries()) {
    if (file.content === undefined) continue;
    const before = reviewed.review.previews[index]?.before ?? '';
    const text = alignLineEndings(before, file.content);
    if (text !== reviewed.plan.files[index]?.content) corrections.set(index, text);
  }
  return corrections;
}

/**
 * The plan and review with the reviewer's rejections and corrections in them.
 *
 * Returns the same object when the reviewer changed nothing. The reviewed
 * before-state is carried over untouched on purpose: reading the files again
 * here would accept a change made during the review and write over it.
 */
export function settleReviewedPlan(
  reviewed: ReviewedPlan,
  changes: readonly ReviewChange[],
  rejectedIds: ReadonlySet<string>,
  edits: PreviewEdits,
): ReviewedPlan {
  const corrections = correctionsOf(reviewed, edits);
  if (rejectedIds.size === 0) {
    return corrections.size === 0 ? reviewed : withContents(reviewed, corrections);
  }
  const settled = settleReview(reviewed.review.previews, changes, rejectedIds, corrections);
  const contents = new Map(
    settled.flatMap(({ index, content }) => (content === null ? [] : [[index, content] as const])),
  );
  const kept = new Set(settled.map((file) => file.index));
  const { plan, review } = withContents(reviewed, contents);
  return {
    plan: { ...plan, files: plan.files.filter((_file, index) => kept.has(index)) },
    review: { ...review, previews: review.previews.filter((_file, index) => kept.has(index)) },
  };
}
