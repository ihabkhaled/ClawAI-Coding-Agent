import { z } from 'zod';

import type { ChatMarkupTranslator } from './chat-markup.types';
import type {
  GoalModePanel,
  GoalModeRefusedMessage,
  GoalModeStatusMessage,
} from './goal-mode-markup.types';

const goalModeStatusSchema = z.object({
  type: z.literal('goalModeStatus'),
  runId: z.string().min(1).max(200),
  statement: z.string().min(1).max(2_000),
  checks: z
    .array(
      z.object({
        id: z.string().min(1).max(50),
        text: z.string().min(1).max(500),
        state: z.enum(['met', 'open', 'waived']),
      }),
    )
    .min(1)
    .max(12),
  usage: z.object({
    turnsUsed: z.number().int().min(0),
    elapsedMs: z.number().int().min(0),
    spendDisplay: z.string().min(1).max(100),
  }),
  limits: z.object({
    maxTurns: z.number().int().min(1),
    maxWallClockMs: z.number().int().min(1),
    spendLimitDisplay: z.string().min(1).max(100),
  }),
  outcome: z.enum(['continue', 'stop-budget', 'stop-met', 'stop-stopped']),
});

/** The status update to post to the panel, or `null` when it is malformed. */
export function toGoalModeStatusMessage(
  status: Omit<GoalModeStatusMessage, 'type'>,
): GoalModeStatusMessage | null {
  const parsed = goalModeStatusSchema.safeParse({ type: 'goalModeStatus', ...status });
  return parsed.success ? parsed.data : null;
}

/** Posts a status update to every open panel. False when nothing was holding one. */
export async function postGoalModeStatusTo(
  panels: readonly GoalModePanel[],
  status: Omit<GoalModeStatusMessage, 'type'>,
): Promise<boolean> {
  const message = toGoalModeStatusMessage(status);
  if (message === null || panels.length === 0) return false;
  const results = await Promise.all(
    panels.map((panel) => panel.target.webview.postMessage(message)),
  );
  return results.some(Boolean);
}

/** The refusal to post back when a start request's statement or limits were rejected. */
export function toGoalModeRefusedMessage(
  requestId: string,
  refusal: string,
): GoalModeRefusedMessage {
  return { type: 'goalModeRefused', requestId, refusal };
}

/**
 * The panel's goal-mode form: a statement, its done checks, and the three
 * limits goal mode requires before a run may start.
 *
 * It renders hidden and replaces the ordinary composer only once the host
 * posts `goalModeOpen` — goal mode is a mode the user asks for, not a second
 * place to type beside the one they already have.
 */
export function renderGoalModeMarkup(translated: ChatMarkupTranslator): string {
  return `<section id="goalMode" class="goal-mode" hidden aria-label="${translated('Goal mode')}">
      <h2 class="goal-mode-title">${translated('Goal mode')}</h2>
      <p class="goal-mode-hint">${translated('State a goal and the checks that must pass before this run ends. The model cannot edit these checks.')}</p>
      <label for="goalStatement">${translated('Goal')}</label>
      <textarea id="goalStatement" class="goal-statement" maxlength="2000" required></textarea>
      <div id="goalChecks" class="goal-checks" role="list" aria-label="${translated('Done checks')}"></div>
      <button id="goalAddCheck" type="button" class="icon-button goal-add-check">${translated('Add a check')}</button>
      <fieldset class="goal-limits">
        <legend>${translated('Required limits')}</legend>
        <label for="goalMaxTurns">${translated('Turn limit')}</label>
        <input id="goalMaxTurns" type="number" min="1" max="100" required>
        <label for="goalMaxMinutes">${translated('Time limit (minutes)')}</label>
        <input id="goalMaxMinutes" type="number" min="1" max="120" required>
        <label for="goalMaxSpend">${translated('Spend limit (USD)')}</label>
        <input id="goalMaxSpend" type="number" min="0.01" max="100" step="0.01" required>
      </fieldset>
      <div class="goal-mode-actions">
        <button id="goalStart" type="submit" class="primary-button">${translated('Start goal mode')}</button>
        <button id="goalStop" type="button" class="secondary-button" hidden>${translated('Stop')}</button>
      </div>
      <p id="goalStatus" class="goal-status" role="status" aria-live="polite"></p>
    </section>`;
}
