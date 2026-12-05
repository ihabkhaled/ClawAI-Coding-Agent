# Context meter and per-run token estimate

> The composer shows how full the selected model's context window is, what is using it, and offers to
> summarize at the same point the compaction trigger already does.

## Business why

- Backlog item 4, `docs/plans/2026-12-05-feature-backlog.md` ("Where we stand"): "Context meter — Not found
  in the panel" while Claude Code already shows context usage. User value High, security risk Low, size S.
- The existing `conversationTokenMeter` chip (`src/webview/chat-markup.ts`) shows only a running token count
  with no total, no percent and no state; `contextCount` reads the static placeholder `Not collected yet`
  and nothing in `media/chat.js` ever fills it in.

## Product why

- Problem: a person cannot tell how close a conversation is to overflowing, or what is taking the room, until
  the server has already dropped the oldest turns or a compaction modal interrupts the run.
- Acceptance criteria (backlog item 4):
  - The composer shows used and total context for the selected model, and what takes the space.
  - An unknown window or `AUTO` routing shows "unknown", never a guessed number.
  - Offers compaction at the same threshold the compaction trigger uses.
  - Meets screen reader and right-to-left rules.

## How it works

- `src/core/context-meter.ts` (`contextMeter(spentTokens, capacity, breakdown?)`): pure function, no `vscode`
  import. Reuses `contextBudget` and `truncationRisk` (`src/core/context-budget.ts`), `shouldCompact`
  (`src/core/context-compaction.ts`) and `usedPercentOf` (`src/core/compaction-trigger-offers.ts`) rather than
  redefining the reserve fraction or the `0.9`/`0.85` thresholds. A `null` capacity — which
  `selectedModelCapacity` (`src/core/model-catalog.ts`) already returns for an unreported window or any
  router-selected routing mode, `AUTO` included — always yields `state: 'unknown'`, `totalTokens: null` and
  `percent: null`.
- `src/webview/context-meter-markup.ts` (`renderContextMeterMarkup`): renders the meter from one
  `ContextMeterResult`, following the `ChatMarkupTranslator` pattern used by
  `src/webview/chat-composer-markup.ts`. The filled bar is `role="progressbar"` with
  `aria-valuemin`/`aria-valuemax`/`aria-valuenow` and an `aria-label` carrying the same sentence as the visible
  text, so a screen reader gets the same information as a sighted user. The fill uses the logical
  `inline-size` CSS property (not `width`), so it grows from the correct edge in a right-to-left layout with no
  direction-specific CSS of its own. The unknown state renders no progressbar and no number at all.
- `src/webview/context-meter-message.ts` / `.types.ts` (`toContextMeterMessage`, `postContextMeterTo`): the
  host-to-panel message that would carry a `ContextMeterResult` to an open conversation panel, mirroring
  `src/webview/chat-compaction-offer.ts`'s shape and delivery contract (posts only to panels holding the given
  thread; returns `false` for a malformed update or no holder).
- Breakdown categories are a fixed set (`systemPrompt | tools | history | attachments | other`,
  `ContextMeterCategory`) rather than a free string, so every category has a translated label the markup
  knows how to show; nothing currently supplies real numbers for them (see Known gaps).

## Decisions

- `offerCompaction` is decided against `availableForPrompt` (`shouldCompact`'s own denominator), exactly as
  the compaction trigger decides it, so the meter and the trigger can never disagree about when a conversation
  is nearly full. The displayed `percent` is of the whole window (`capacity`), because that is the number the
  "used and total" wording in the acceptance criteria calls the total; the two are deliberately not required
  to cross their thresholds together.
- Numbers are formatted with `String()`, never passed through the translator: a translator has nothing to
  translate in a digit string, and every translated string is a whole, grammatical sentence with the numbers
  substituted in afterwards (`'{0} of {1} tokens used'`), not word fragments concatenated at different
  positions per locale.
- The state (`ok` / `tight` / `over`) is carried in `data-state`, in the visible text and in the `aria-label`
  together, not as a color-only signal.

## Tests and evidence

- `tests/unit/context-meter.test.ts`: known capacity gives a percent and the right state; `null` capacity and
  `AUTO` routing (via `selectedModelCapacity`) both give `unknown` with no percent; compaction is offered at
  exactly `0.9` of `availableForPrompt` and not a token sooner; a supplied breakdown passes through unchanged.
- `tests/unit/context-meter-markup.test.ts`: unknown rendering has no progressbar and no number; known
  rendering exposes the accessible `aria-valuemin`/`max`/`now` and `aria-label`; every human-readable label
  goes through the translator while token counts never do; the breakdown list and the compaction hint appear
  only when the result supplies them.
- `tests/unit/context-meter-message.test.ts`: valid and invalid shapes for `toContextMeterMessage`
  (empty thread, a category outside the fixed set, an out-of-range percent, a negative token count, a state
  outside the fixed set); `postContextMeterTo` posts only to the panel holding the given thread and never
  posts a malformed update.

## Known gaps and risks

- Not wired: nothing in `src/webview/chat-composer-markup.ts` or `media/chat.js` calls
  `renderContextMeterMarkup`, computes a `contextMeter()` result, or sends/receives a `contextMeter` message.
  The existing `conversationTokenMeter` chip and `contextWarning` text are unchanged.
- No data source for the breakdown yet. `src/sdk/tool-catalog-size.ts` can estimate a tools figure; there is no
  known source for a system-prompt, history or attachments figure.
- GAP: which token count should drive the meter — the panel's running total (what `AutoCompactionService`
  already uses) or a `chars/4` estimate of the unsent draft (`estimateTextTokens`) — and whether to label an
  estimate as one. Recommendation in the build report: the running total for the sent conversation, an
  estimate only for the unsent draft.
- GAP: whether to add a `tight` visual state at `0.85` of `availableForPrompt` (reusing `truncationRisk`) was
  a design choice made without an owner sign-off; the acceptance criteria only require the `0.9` compaction
  threshold.

## Open questions

- GAP: who owns writing the twelve non-English translations for the new strings (see the build report's
  `localeKeysNeeded`), and when do they land — `npm run l10n:build` was deliberately not run this wave to avoid
  touching `l10n/bundle.l10n.*.json` while another agent's gate fixes are uncommitted.
