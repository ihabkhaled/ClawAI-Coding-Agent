import type {
  ModelTeamBrief,
  ModelTeamHelper,
  ModelTeamLimits,
  ModelTeamReport,
} from '../core/model-team.types';
import type { ModelHelper } from './feature-host.types';

export interface ModelTeamServicePorts {
  readonly models: ModelHelper;
  /**
   * Asked before anything is sent, once per helper. False skips the helper: its
   * provider has not been allowed to receive this content.
   */
  consent(helper: ModelTeamHelper): Promise<boolean>;
  now(): Date;
  /** The user-facing words for an answer that was not in the agreed shape. */
  readonly unreadableAnswer: () => string;
  readonly consentMissing: () => string;
}

export interface ModelTeamReviewInput {
  readonly brief: ModelTeamBrief;
  readonly helpers: readonly ModelTeamHelper[];
  readonly limits: ModelTeamLimits;
  readonly primary: string;
  /** The user's stop, or an account change. */
  readonly signal: AbortSignal;
}

export type ModelTeamReviewer = (input: ModelTeamReviewInput) => Promise<ModelTeamReport>;
