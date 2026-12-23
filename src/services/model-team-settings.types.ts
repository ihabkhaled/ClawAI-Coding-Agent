import type { ModelTeamLimits } from '../core/model-team.types';

export interface ModelTeamSettings {
  readonly enabled: boolean;
  /** Catalogue model keys, at most two. */
  readonly helpers: readonly string[];
  readonly limits: ModelTeamLimits;
}
