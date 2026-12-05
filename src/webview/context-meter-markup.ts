import type { ContextMeterCategory, ContextMeterResult } from '../core/context-meter.types';
import type { ChatMarkupTranslator } from './chat-markup.types';

/** The English label for each fixed breakdown category, translated at render time. */
const CATEGORY_LABEL: Readonly<Record<ContextMeterCategory, string>> = {
  systemPrompt: 'System prompt',
  tools: 'Tools',
  history: 'Conversation history',
  attachments: 'Attachments',
  other: 'Other',
};

function withTokens(template: string, first: number, second: number): string {
  return template.replace('{0}', String(first)).replace('{1}', String(second));
}

/**
 * Renders the composer's context meter from one `contextMeter` result.
 *
 * `translated` is the same escaping translator every webview section already
 * uses (`ChatMarkupTranslator`): every piece of human-readable text here,
 * including each breakdown category's label, goes through it, so it is
 * escaped exactly the way the rest of the panel is. Numbers are never passed
 * through it — they are formatted with `String`, which cannot contain
 * anything that needs escaping, and a translator has nothing to translate in
 * a digit string.
 *
 * `inline-size` is used for the fill bar rather than `width`, so the bar
 * grows from the correct edge in a right-to-left layout without any
 * direction-specific CSS of its own. There is no color-only signal: the
 * state (`ok` / `tight` / `over`) is carried as `data-state` for styling and
 * is also in the text and the `aria-label`, so it reaches a screen reader
 * and a user who cannot see color the same way.
 */
export function renderContextMeterMarkup(
  result: ContextMeterResult,
  translated: ChatMarkupTranslator,
): string {
  if (result.state === 'unknown' || result.totalTokens === null || result.percent === null) {
    return `<div id="contextMeter" class="context-meter" data-state="unknown">
      <span class="context-meter-label">${translated('Context')}</span>
      <span id="contextMeterValue" class="context-meter-value" role="status">${translated('Unknown — select a model to see context usage')}</span>
    </div>`;
  }

  const percent = Math.min(100, Math.max(0, result.percent));
  const usedText = String(result.usedTokens);
  const totalText = String(result.totalTokens);
  const valueLabel = withTokens(
    translated('{0} of {1} tokens used'),
    result.usedTokens,
    result.totalTokens,
  );

  const breakdownMarkup =
    result.breakdown.length === 0
      ? ''
      : `<ul id="contextMeterBreakdown" class="context-meter-breakdown" aria-label="${translated('What is using the context window')}">${result.breakdown
          .map(
            (item) =>
              `<li><span class="context-meter-breakdown-label">${translated(CATEGORY_LABEL[item.category])}</span><span class="context-meter-breakdown-value">${String(item.tokens)}</span></li>`,
          )
          .join('')}</ul>`;

  const compactionHint = result.offerCompaction
    ? `<p id="contextMeterCompactionHint" class="context-meter-hint" role="status">${translated('This conversation is nearly full. Summarizing keeps it going without losing what matters.')}</p>`
    : '';

  return `<div id="contextMeter" class="context-meter" data-state="${result.state}">
      <span class="context-meter-label">${translated('Context')}</span>
      <div id="contextMeterBar" class="context-meter-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${totalText}" aria-valuenow="${usedText}" aria-label="${valueLabel}">
        <span class="context-meter-fill" style="inline-size: ${String(percent)}%"></span>
      </div>
      <span id="contextMeterValue" class="context-meter-value">${valueLabel}</span>
      ${breakdownMarkup}
      ${compactionHint}
    </div>`;
}
