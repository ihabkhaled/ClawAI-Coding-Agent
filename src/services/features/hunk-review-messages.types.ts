/** What the panel may ask for. Checked by `hunkReviewRequestSchema`. */
export type HunkReviewRequest =
  | { readonly type: 'sync' }
  | {
      readonly type: 'decide';
      readonly reviewId: string;
      readonly changeId: string;
      readonly accepted: boolean;
    }
  | { readonly type: 'decideAll'; readonly reviewId: string; readonly accepted: boolean };

export interface HunkReviewLine {
  readonly sign: '+' | '-';
  readonly text: string;
}

/** One change as the panel lists it. Every word in it is already translated. */
export interface HunkReviewItem {
  readonly id: string;
  readonly label: string;
  readonly path: string;
  readonly counts: string;
  readonly lines: readonly HunkReviewLine[];
  readonly truncated: boolean;
}

export interface HunkReviewDecisions {
  readonly reviewId: string;
  readonly rejectedIds: readonly string[];
  readonly summary: string;
}

export type HunkReviewMessage =
  | { readonly type: 'closed' }
  | ({ readonly type: 'decided' } & HunkReviewDecisions)
  | ({
      readonly type: 'opened';
      readonly changes: readonly HunkReviewItem[];
    } & HunkReviewDecisions);
