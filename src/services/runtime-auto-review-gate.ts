import type { AutoReviewOutcome, AutoReviewPort } from '../core/auto-review.types';
import type {
  RuntimeReviewAnswer,
  RuntimeReviewPorts,
  RuntimeReviewQuestion,
} from './runtime-auto-review-gate.types';

/**
 * Where the policy adapter's question meets reviewed auto mode.
 *
 * With nothing attached the question goes straight to the person, exactly as it
 * did before the mode existed. The gate can answer yes or no only from a
 * reviewer's outcome; any failure of the reviewer becomes the person's question.
 */
export class RuntimeAutoReviewGate {
  private reviewer: AutoReviewPort | undefined;

  /** Puts a reviewer in front of the approval card until the returned stop is called. */
  attach(reviewer: AutoReviewPort): () => void {
    this.reviewer = reviewer;
    return () => {
      if (this.reviewer === reviewer) this.reviewer = undefined;
    };
  }

  async decide(
    { invocation, request, code, personRequired }: RuntimeReviewQuestion,
    ports: RuntimeReviewPorts,
    signal: AbortSignal | undefined,
  ): Promise<RuntimeReviewAnswer> {
    const reviewer = this.reviewer;
    if (reviewer === undefined) return { approved: await ports.askPerson(), decidedBy: 'user' };
    // The user's own hook comes before the reviewer: a reviewer's yes must not skip a refusal.
    if ((await ports.refusedByHook?.()) === true) return { approved: false, decidedBy: 'user' };
    const candidate = {
      code,
      personRequired,
      request,
      toolName: invocation.toolName,
      operation: invocation.operation,
      arguments: invocation.arguments,
    };
    const outcome = await reviewer
      .review(candidate, signal)
      .catch((): AutoReviewOutcome => ({ kind: 'ask', cause: 'error', reviewed: false }));
    signal?.throwIfAborted();
    if (outcome.kind !== 'ask') {
      return { approved: outcome.kind === 'approved', decidedBy: 'reviewer' };
    }
    if (outcome.reviewed) await ports.leftToPerson();
    const approved = await ports.askPerson(true);
    // A card withdrawn because the run stopped is not the person's answer.
    if (signal?.aborted !== true) reviewer.userDecided(candidate, outcome.cause, approved);
    return { approved, decidedBy: 'user' };
  }
}
