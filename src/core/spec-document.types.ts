import type { SPEC_STEPS } from './spec-document.constants';

export type SpecStep = (typeof SPEC_STEPS)[number];

/** The text of each file as `normalizeSpecText` leaves it; undefined when there is none. */
export type SpecTexts = Readonly<Record<SpecStep, string | undefined>>;

/** What this user's own state remembers about one file. Never read from the repository. */
export interface SpecStepRecord {
  /** The revision the user approved. */
  readonly approved?: string | undefined;
  /** The revision of the earlier files this one was written from or approved against. */
  readonly basedOn?: string | undefined;
}

export type SpecRecord = Readonly<Partial<Record<SpecStep, SpecStepRecord>>>;

/** `outdated`: an earlier file has changed since this one was written. */
export type SpecStepState = 'approved' | 'draft' | 'missing' | 'outdated';

export type SpecStepStates = Readonly<Record<SpecStep, SpecStepState>>;

export type SpecAnswerRefusal = 'no-document' | 'no-tasks' | 'too-long';

export type SpecAnswerResult =
  | { readonly ok: true; readonly text: string }
  | { readonly ok: false; readonly refusal: SpecAnswerRefusal };

export type SpecApprovalRefusal = 'earlier-step' | 'hidden-characters' | 'missing' | 'stale';

export type SpecApprovalResult =
  | { readonly ok: true; readonly record: SpecRecord }
  | { readonly ok: false; readonly refusal: SpecApprovalRefusal };
