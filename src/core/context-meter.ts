import { usedPercentOf } from './compaction-trigger-offers';
import { contextBudget, truncationRisk } from './context-budget';
import { shouldCompact } from './context-compaction';
import { BYTES_PER_TOKEN_ESTIMATE } from './context-meter.constants';

import type {
  ContextMeterBreakdownItem,
  ContextMeterResult,
  ContextMeterState,
  ContextTextSize,
} from './context-meter.types';

/**
 * Turns a running token total and a model's window into what the composer's
 * context meter shows.
 *
 * A `null` capacity — an unreported window, or a routing mode the router has
 * not picked a model for yet (`selectedModelCapacity` already returns `null`
 * for both) — always reads `unknown`, never a guessed number: this is the
 * one number a person acts on by compacting or starting over, and a wrong
 * guess is worse than admitting the window isn't known.
 *
 * Compaction is offered at exactly the threshold the compaction trigger
 * itself uses (`shouldCompact`, `COMPACTION_THRESHOLD`), so the meter and the
 * trigger can never disagree about when a conversation is nearly full. The
 * percentage shown is of the whole window (`capacity`), because that is the
 * number this meter's label calls "total"; the compaction offer is decided
 * separately, against the narrower prompt allowance, exactly as the trigger
 * already does.
 */
export function contextMeter(
  spentTokens: number,
  capacity: number | null,
  breakdown: readonly ContextMeterBreakdownItem[] = [],
): ContextMeterResult {
  const budget = contextBudget(capacity);
  if (budget === undefined) {
    return {
      state: 'unknown',
      usedTokens: spentTokens,
      totalTokens: null,
      percent: null,
      offerCompaction: false,
      breakdown,
    };
  }

  const risk = truncationRisk(budget, spentTokens);
  const state: ContextMeterState = risk === 'none' ? 'ok' : risk;

  return {
    state,
    usedTokens: spentTokens,
    totalTokens: budget.capacity,
    percent: usedPercentOf(budget.capacity, spentTokens),
    offerCompaction: shouldCompact(budget, spentTokens).compact,
    breakdown,
  };
}

/**
 * What is using the tokens already spent: the user's messages, the answers and
 * everything else.
 *
 * The two text figures are estimates and the rest is what remains of the total,
 * so the parts always add up to the number on the meter. When the text alone is
 * larger than the total (an older conversation whose turns carry no count), no
 * split is true, and none is given.
 */
export function contextBreakdown(
  spentTokens: number,
  text: ContextTextSize,
): readonly ContextMeterBreakdownItem[] {
  const messages = Math.ceil(text.messageBytes / BYTES_PER_TOKEN_ESTIMATE);
  const answers = Math.ceil(text.answerBytes / BYTES_PER_TOKEN_ESTIMATE);
  const rest = spentTokens - messages - answers;
  if (rest < 0) return [];
  const items: readonly ContextMeterBreakdownItem[] = [
    { category: 'messages', tokens: messages },
    { category: 'answers', tokens: answers },
    { category: 'rest', tokens: rest },
  ];
  return items.filter((item) => item.tokens > 0);
}
