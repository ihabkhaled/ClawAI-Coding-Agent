import type { PolicyRule } from './policy-v2';

/** Fix runs one watch may start, unless the user's setting says otherwise. */
export const CI_WATCH_DEFAULT_ATTEMPTS = 3;
export const CI_WATCH_MAX_ATTEMPTS = 10;

/** Minutes one watch may last in total, waiting and fixing together. */
export const CI_WATCH_DEFAULT_MINUTES = 120;
export const CI_WATCH_MIN_MINUTES = 5;
export const CI_WATCH_MAX_MINUTES = 720;

/** How the checks of one commit are polled; the total time limit bounds it too. */
export const CI_WATCH_POLICY = {
  firstDelayMs: 15_000,
  maxDelayMs: 120_000,
  /** Polls in a row that may find no check at all before giving up. */
  maxEmptyPolls: 6,
  maxConsecutiveErrors: 3,
  /** GitHub may report the old head for a moment after a push. */
  headRetries: 3,
  headRetryDelayMs: 5_000,
} as const;

/** Failing jobs whose logs one fix run is given, and how much of each. */
export const CI_WATCH_MAX_JOB_LOGS = 4;
export const CI_WATCH_JOB_LOG_CHARS = 8_000;
/** Read before cleaning, so cleaning stays cheap and the cut never exposes half a secret. */
export const CI_WATCH_RAW_LOG_CHARS = 100_000;

export const CI_WATCH_CHECK_NAME_CHARS = 200;
/** Failing check names one fix prompt lists. */
export const CI_WATCH_MAX_NAMES = 30;
export const CI_WATCH_CHECK_PAGES = 5;
export const CI_WATCH_CHECK_PAGE_SIZE = 100;

export const CI_COMMIT_PATTERN = /^[0-9a-f]{40}$/u;
/** A branch name neither `git` nor `gh` can read as an option or a placeholder. */
export const CI_BRANCH_PATTERN = /^[A-Za-z0-9_][A-Za-z0-9._/-]{0,199}$/u;

/** Files and folders that decide what CI checks, in lower case. */
export const CI_GUARD_NAMES = [
  '.github',
  '.gitlab-ci.yml',
  '.circleci',
  '.buildkite',
  '.husky',
  'azure-pipelines.yml',
  'bitbucket-pipelines.yml',
  'jenkinsfile',
] as const;

export const CI_TEST_PATH =
  /(?:^|\/)(?:tests?|__tests__)\/|\.(?:test|spec)\.[a-z]+$|_test\.[a-z]+$/iu;

/** Ways a change turns a check off instead of fixing what it found. */
export const CI_WEAKENING_PATTERNS: readonly RegExp[] = [
  /\b(?:it|test|describe|context|suite)\.(?:skip|only|todo|fixme)\b/u,
  /\bx(?:it|describe|test)\(/u,
  /@(?:Disabled|Ignore)\b/u,
  /\bpytest\.mark\.(?:skip|xfail)/u,
  /\bt\.Skip(?:f|Now)?\(/u,
  /#\[ignore\b/u,
  /eslint-disable/u,
  /@ts-(?:ignore|nocheck|expect-error)/u,
  /# ?(?:noqa|type: ?ignore)\b/u,
];

const refused = [
  '*gh*pr*merge*',
  '*gh*api*merge*',
  '*api.github.com*merge*',
  'mcp *merge*',
  '*--no-verify*',
  '*hookspath*',
  '*husky=0*',
  '*[skip ci]*',
  '*[ci skip]*',
];

/**
 * What a fix run may not do, or must ask for, on top of the ordinary policy
 * and whatever the permission mode. Rules can only tighten.
 */
export const CI_WATCH_RUN_RULES: readonly PolicyRule[] = [
  {
    tool: 'workspace.pull-request',
    operation: 'merge',
    outcome: 'deny',
    reason: 'A CI fix run never merges.',
  },
  ...refused.map((commandGlob): PolicyRule => ({
    commandGlob,
    outcome: 'deny',
    reason: 'A CI fix run never merges or goes around a check.',
  })),
  { commandGlob: '*push*', outcome: 'ask', reason: 'A push needs approval.' },
  ...CI_GUARD_NAMES.flatMap((name): PolicyRule[] => [
    { pathGlob: `*${name}*`, outcome: 'ask', reason: 'This file decides what CI checks.' },
    { commandGlob: `*${name}*`, outcome: 'ask', reason: 'This file decides what CI checks.' },
  ]),
];
