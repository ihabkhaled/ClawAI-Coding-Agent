import type { PolicyRequest } from '../core/policy-v2';
import type { ToolInvocation } from '../core/runtime/runtime-tool-contracts';

/** One call the policy asks about, and whether anything beyond the mode insists on a person. */
export interface RuntimeReviewQuestion {
  readonly invocation: ToolInvocation;
  readonly request: PolicyRequest;
  readonly code: string;
  readonly personRequired: boolean;
}

export interface RuntimeReviewPorts {
  /** True when a user's `approval-requested` hook refuses this call. A refusal is final, whoever would answer. */
  readonly refusedByHook?: () => Promise<boolean>;
  /** Shows the ordinary approval card and waits for it. `hookChecked` says the hook already passed. */
  readonly askPerson: (hookChecked?: boolean) => Promise<boolean>;
  /** Journals that a reviewer looked and left the answer to the person. */
  readonly leftToPerson: () => Promise<void>;
}

export interface RuntimeReviewAnswer {
  readonly approved: boolean;
  readonly decidedBy: 'reviewer' | 'user';
}
