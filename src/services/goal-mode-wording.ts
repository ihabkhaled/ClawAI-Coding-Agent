import * as vscode from 'vscode';

import { formatMicroUsd } from '../core/account-usage';
import {
  MAX_GOAL_LOOP_MINUTES,
  MAX_GOAL_LOOP_SPEND_MICRO_USD,
  MAX_GOAL_LOOP_TURNS,
  MIN_GOAL_LOOP_MINUTES,
  MIN_GOAL_LOOP_SPEND_MICRO_USD,
  MIN_GOAL_LOOP_TURNS,
} from '../core/goal-loop.constants';
import { MAX_GOAL_CHECKS } from '../core/run-goal.constants';

import type { GoalModeStatusMessage } from '../core/goal-mode-messages.types';
import type { GoalEndReason, GoalModeView, GoalStartProblem } from './goal-mode-runner.types';
import type { GoalModeStatus } from './goal-mode-service';

const OUTCOMES: Readonly<Record<GoalModeView['state'], GoalModeStatusMessage['outcome']>> = {
  boundary: 'stop-ended',
  'check-refused': 'stop-ended',
  checking: 'continue',
  met: 'stop-met',
  reload: 'stop-ended',
  'run-ended': 'stop-ended',
  running: 'continue',
  spend: 'stop-budget',
  'spend-unreadable': 'stop-ended',
  stopped: 'stop-stopped',
  time: 'stop-budget',
  turns: 'stop-budget',
  waiting: 'waiting',
};

/** Said once when a goal starts that can cost nothing, so its spend limit never ends it. */
export function goalFreeSpendText(): string {
  return vscode.l10n.t(
    'This goal costs you nothing extra (the model is included in your plan, or charging is off), so the spend limit does not apply; the turn and time limits do.',
  );
}

/** Why the goal ended, in the user's language. */
export function goalEndText(reason: GoalEndReason): string {
  const texts: Readonly<Record<GoalEndReason, string>> = {
    boundary: vscode.l10n.t('Goal ended: the account or workspace folder changed.'),
    'check-refused': vscode.l10n.t('Goal ended: a done check was not allowed to run.'),
    met: vscode.l10n.t('Goal reached: every done check passed.'),
    reload: vscode.l10n.t(
      'Goal mode ended because the window was reloaded. Start it again to continue.',
    ),
    'run-ended': vscode.l10n.t('Goal ended: the run stopped before the goal was reached.'),
    spend: vscode.l10n.t('Goal ended: the spend limit was reached.'),
    'spend-unreadable': vscode.l10n.t(
      'Goal ended: ClawAI could not read what was spent, so it could not hold the spend limit.',
    ),
    stopped: vscode.l10n.t('Goal stopped.'),
    time: vscode.l10n.t('Goal ended: the time limit was reached.'),
    turns: vscode.l10n.t('Goal ended: the turn limit was reached.'),
  };
  return texts[reason];
}

function stateText({ state, status }: GoalModeView): string {
  if (state === 'running') {
    return vscode.l10n.t('Working on turn {0}…', String(status.usage.turnsUsed + 1));
  }
  if (state === 'checking') return vscode.l10n.t('Running the done checks…');
  if (state === 'waiting') return vscode.l10n.t('Your answer is needed: are these checks done?');
  return goalEndText(state);
}

function usageText(
  { limits, usage }: GoalModeStatus,
  locale: string,
  unpricedTokens: number | undefined,
): string {
  if (unpricedTokens !== undefined) {
    return vscode.l10n.t(
      'Turns {0} of {1} · Minutes {2} of {3} · Spend unknown: ClawAI reported no cost for {4} tokens, so the limit of {5} cannot count them.',
      String(usage.turnsUsed),
      String(limits.maxTurns),
      String(Math.floor(usage.elapsedMs / 60_000)),
      String(Math.round(limits.maxWallClockMs / 60_000)),
      unpricedTokens.toLocaleString(locale),
      formatMicroUsd(limits.maxSpendMicroUsd, locale),
    );
  }
  return vscode.l10n.t(
    'Turns {0} of {1} · Minutes {2} of {3} · Spend {4} of {5}',
    String(usage.turnsUsed),
    String(limits.maxTurns),
    String(Math.floor(usage.elapsedMs / 60_000)),
    String(Math.round(limits.maxWallClockMs / 60_000)),
    formatMicroUsd(usage.spendMicroUsd, locale),
    formatMicroUsd(limits.maxSpendMicroUsd, locale),
  );
}

/** Why a goal could not start, in the user's language. */
export function goalStartProblemText(problem: GoalStartProblem, locale: string): string {
  const texts: Readonly<Record<GoalStartProblem, string>> = {
    busy: vscode.l10n.t('A goal is already running in this window. Stop it first.'),
    command: vscode.l10n.t(
      'A command check must be one program with its arguments, without shell operators such as && or |.',
    ),
    goal: vscode.l10n.t(
      'State a goal and between 1 and {0} different checks.',
      String(MAX_GOAL_CHECKS),
    ),
    minutes: vscode.l10n.t(
      'The time limit must be between {0} and {1} minutes.',
      String(MIN_GOAL_LOOP_MINUTES),
      String(MAX_GOAL_LOOP_MINUTES),
    ),
    spend: vscode.l10n.t(
      'The spend limit must be between {0} and {1}.',
      formatMicroUsd(MIN_GOAL_LOOP_SPEND_MICRO_USD, locale),
      formatMicroUsd(MAX_GOAL_LOOP_SPEND_MICRO_USD, locale),
    ),
    turns: vscode.l10n.t(
      'The turn limit must be a whole number between {0} and {1}.',
      String(MIN_GOAL_LOOP_TURNS),
      String(MAX_GOAL_LOOP_TURNS),
    ),
  };
  return texts[problem];
}

/**
 * Turns a goal's raw numbers into the message the panel is allowed to render.
 * The spend amounts are formatted here, in the host, because `src/webview/`
 * may never compute or format a money amount (F108): the panel only ever
 * displays the strings it is given.
 */
export function toGoalModeStatusPayload(
  view: GoalModeView,
  locale: string,
): Omit<GoalModeStatusMessage, 'type'> {
  const { runId, state, status } = view;
  return {
    runId,
    statement: status.goal.statement,
    checks: status.goal.checks.map(({ id, state: checkState, text }) => ({
      id,
      text,
      state: checkState,
    })),
    usageText: usageText(status, locale, view.unpricedTokens),
    stateText: stateText(view),
    outcome: OUTCOMES[state],
  };
}
