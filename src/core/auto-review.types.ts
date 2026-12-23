import type { PolicyRequest } from './policy-v2';

/** One call the policy would put to a person, with everything the rails need to judge it. */
export interface AutoReviewCandidate {
  /** Why the policy asked; only an ordinary mode question may be reviewed. */
  readonly code: string;
  /** True when a project, run, protected-path or other rule insists on a person's answer. */
  readonly personRequired: boolean;
  readonly request: PolicyRequest;
  readonly toolName: string;
  readonly operation: string;
  readonly arguments: Readonly<Record<string, unknown>>;
}

/** Why a call goes to the person. Up to `blocked-before`, no model was asked about it. */
export type AutoReviewAskCause =
  | 'off'
  | 'policy'
  | 'kind'
  | 'path'
  | 'secret'
  | 'command'
  | 'too-large'
  | 'paused'
  | 'blocked-before'
  | 'cancelled'
  | 'changed'
  | 'error'
  | 'timeout'
  | 'unparseable'
  | 'unsure'
  /** Today's own limit on reviewer questions is used up; the person is asked as usual. */
  | 'daily-limit';

export type AutoReviewOutcome =
  | { readonly kind: 'approved' }
  | { readonly kind: 'blocked' }
  | {
      readonly kind: 'ask';
      readonly cause: AutoReviewAskCause;
      /** True when a model was really asked, so the verdict belongs in the journal. */
      readonly reviewed: boolean;
    };

/** What the policy adapter calls. It only ever learns the outcome. */
export interface AutoReviewPort {
  review(candidate: AutoReviewCandidate, signal?: AbortSignal): Promise<AutoReviewOutcome>;
  /** The person's own answer to a call that was left to them. */
  userDecided(candidate: AutoReviewCandidate, cause: AutoReviewAskCause, approved: boolean): void;
}

/** One line of "who decided what", for the user to read. Never the raw arguments. */
export interface AutoReviewRecord {
  readonly at: number;
  readonly tool: string;
  readonly target: string;
  readonly decidedBy: 'reviewer' | 'user';
  readonly decision: 'approved' | 'blocked' | 'asked' | 'denied';
  readonly cause?: AutoReviewAskCause;
  /** The reviewer's own words: untrusted text, only ever shown as text. */
  readonly reason?: string;
}

export interface AutoReviewDependencies {
  /** The confirmed reviewer model, or undefined while the mode is off or not confirmed. */
  readonly modelKey: () => string | undefined;
  readonly ask: (prompt: string, modelKey: string, signal: AbortSignal) => Promise<string>;
  readonly onRecord: (record: AutoReviewRecord) => void;
  /**
   * Takes one question from today's allowance, false when it is used up. Absent
   * means no daily limit (the tests of the pure reviewer).
   */
  readonly mayAsk?: () => boolean;
  /** How many calls are with the reviewer right now. */
  readonly onPending?: (pending: number) => void;
}

export type AutoReviewAnswer =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'none'; readonly cause: 'cancelled' | 'error' | 'timeout' };

export interface AutoReviewParsedAnswer {
  readonly verdict: 'approve' | 'block' | 'unsure';
  readonly reason: string;
}
