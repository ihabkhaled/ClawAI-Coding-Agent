import type { ModelTeamLimits } from './model-team.types';

/** One primary model plus at most this many helpers. */
export const MODEL_TEAM_MAX_HELPERS = 2;

/** Used when the user set no ceiling of their own, or an invalid one. */
export const MODEL_TEAM_DEFAULT_LIMITS: ModelTeamLimits = {
  calls: 2,
  tokens: 120_000,
  rounds: 1,
  seconds: 300,
};

export const MODEL_TEAM_LIMIT_RANGES = {
  calls: { minimum: 1, maximum: 8 },
  tokens: { minimum: 20_000, maximum: 1_000_000 },
  rounds: { minimum: 1, maximum: 2 },
  seconds: { minimum: 30, maximum: 900 },
} as const;

/** What one answer is reserved at; the model is asked to stay under it. */
export const MODEL_TEAM_ANSWER_TOKENS = 4_000;

export const MODEL_TEAM_TASK_CHARS = 2_000;
export const MODEL_TEAM_DIFF_CHARS = 60_000;
export const MODEL_TEAM_PATHS_LISTED = 200;
export const MODEL_TEAM_FINDINGS_PER_ANSWER = 10;
/** A longer answer is not parsed at all: no honest answer to this question is this long. */
export const MODEL_TEAM_ANSWER_CHARS = 200_000;

export const MODEL_TEAM_TITLE = 'Model team review';
export const MODEL_TEAM_DECISION_TITLE = 'Model team decision';
