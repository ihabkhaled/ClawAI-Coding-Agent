import { randomUUID } from 'node:crypto';

import type { AfterEditTarget, WrittenFile } from '../core/after-edit-checks.types';
import type { AfterEditPort, AfterEditWatch } from './after-edit-service.types';
import type { EditReview } from './safe-edit-service';
import type { ReviewedPlan } from './safe-edit-service-review';

function targetOf(review: EditReview, preview: EditReview['previews'][number]): AfterEditTarget {
  return {
    root: preview.rootUri ?? review.workspaceFolderUri,
    path: preview.path,
    created: preview.before === null,
  };
}

/** An edit plan ends its run, so each one is compared with its own before-state. */
export function watchReview(
  review: EditReview,
  aftercare: AfterEditPort | undefined,
  signal?: AbortSignal,
): Promise<AfterEditWatch | undefined> {
  const targets = review.previews
    .filter((preview) => preview.after !== null)
    .map((preview) => targetOf(review, preview));
  return aftercare?.watch(targets, randomUUID(), signal) ?? Promise.resolve(undefined);
}

/** The plan and review as the files are after formatting; the same object when nothing changed. */
export async function formatReviewedPlan(
  reviewed: ReviewedPlan,
  aftercare: AfterEditPort | undefined,
  signal?: AbortSignal,
): Promise<{ readonly reviewed: ReviewedPlan; readonly formatted: readonly string[] }> {
  const { plan, review } = reviewed;
  const indexes: number[] = [];
  const files: WrittenFile[] = [];
  for (const [index, preview] of review.previews.entries()) {
    if (preview.after === null) continue;
    indexes.push(index);
    files.push({ ...targetOf(review, preview), text: preview.after });
  }
  const changed = (await aftercare?.format(files, signal)) ?? new Map<number, string>();
  if (changed.size === 0) return { reviewed, formatted: [] };
  const texts = new Map(
    [...changed].flatMap(([position, text]) => {
      const index = indexes[position];
      return index === undefined ? [] : [[index, text] as const];
    }),
  );
  return {
    reviewed: {
      plan: {
        ...plan,
        files: plan.files.map((file, index) => {
          const content = texts.get(index);
          return content === undefined ? file : { ...file, content };
        }),
      },
      review: {
        ...review,
        previews: review.previews.map((preview, index) => {
          const after = texts.get(index);
          return after === undefined ? preview : { ...preview, after };
        }),
      },
    },
    formatted: review.previews.flatMap((preview, index) =>
      texts.has(index) ? [preview.path] : [],
    ),
  };
}
