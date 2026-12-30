import type { ChatMarkupTranslator } from './chat-markup.types';

/**
 * The context meter above the composer, hidden and empty.
 *
 * `media/extras/context-meter.js` fills it from the host's reading. Every
 * sentence it can show is carried here, already translated and escaped, in a
 * data attribute, so the script holds no text of its own; `{0}` and `{1}` are
 * replaced there with plain numbers.
 *
 * The bar is a `meter`, not a `progressbar`: it is a level, nothing is under
 * way. It is not a live region, because the token chip already announces the
 * same total and hearing it twice on every answer helps nobody. Only the offer
 * to summarize is announced.
 */
export function renderContextMeterMarkup(translated: ChatMarkupTranslator): string {
  return `<section id="contextMeter" class="context-meter" data-state="unknown" aria-label="${translated('Context')}"
      data-used="${translated('{0} of {1} tokens used')}"
      data-gap-automatic="${translated('Unknown — select a model to see context usage')}"
      data-gap-unreported="${translated('Unknown — this model does not report the size of its context window')}"
      data-tight="${translated('Context nearly full')}"
      data-over="${translated('Context full')}"
      data-messages="${translated('Your messages (estimated)')}"
      data-answers="${translated('Answers (estimated)')}"
      data-rest="${translated('Files, tools, instructions and earlier messages sent again')}"
      data-reserved="${translated('Kept free for the next answer')}"
      data-free="${translated('Free')}" hidden>
      <div class="context-meter-row">
        <span class="context-meter-label" aria-hidden="true">${translated('Context')}</span>
        <div id="contextMeterBar" class="context-meter-bar" role="meter" aria-label="${translated('Context')}" aria-valuemin="0" hidden>
          <span id="contextMeterFill" class="context-meter-fill"></span>
        </div>
        <span id="contextMeterValue" class="context-meter-value"></span>
        <strong id="contextMeterState" class="context-meter-state" hidden></strong>
      </div>
      <details id="contextMeterDetails" class="context-meter-details" hidden>
        <summary>${translated('What is using the context window')}</summary>
        <ul id="contextMeterBreakdown" class="context-meter-breakdown"></ul>
      </details>
      <div class="context-meter-offer">
        <span id="contextMeterHint" role="status" data-hint="${translated('This conversation is nearly full. Summarizing keeps it going without losing what matters.')}"></span>
        <button id="contextMeterCompact" class="quiet-button" type="button" hidden>${translated('Summarize and continue')}</button>
      </div>
    </section>`;
}
