import type { SubAgentTask } from '../core/multi-agent-dag';
import type { ReviewMyChangesService } from './review-my-changes-service';

/** What the "Review my changes" command needs from outside its own module. */
export interface ReviewMyChangesCommandDependencies {
  readonly service: Pick<ReviewMyChangesService, 'prepare' | 'run'>;
  /** The workspace root key to review, or `undefined` with no workspace open. */
  readonly currentRootKey: () => string | undefined;
  readonly currentEpochs: () => SubAgentTask['epochs'];
  readonly newRunId: () => string;
  /** The content of a `REVIEW.md` at the workspace root, when one exists. */
  readonly readReviewGuidance: () => Promise<string | undefined>;
}
