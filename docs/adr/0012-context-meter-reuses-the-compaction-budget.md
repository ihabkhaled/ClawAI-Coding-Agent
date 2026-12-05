# 0012. The context meter reuses the compaction budget, never a second threshold

Status: accepted, 2026-12-05. Requested by the owner (2026-12-05 feature backlog, item 4).

## Why

- **Business:** backlog item 4 ranks a context meter High user value, Low security risk, S size — Claude Code
  already shows context usage and this agent did not.
- **Product:** a person who cannot see how full a conversation is only learns it when the server drops the
  oldest turns, or when a compaction modal interrupts a run they did not expect to be close to full.
- **Technical:** `src/core/context-budget.ts` (`contextBudget`, `truncationRisk`) and
  `src/core/context-compaction.ts` (`shouldCompact`, `COMPACTION_THRESHOLD = 0.9`) already compute exactly
  this question for the auto-compaction trigger. A second meter with its own idea of "nearly full" would be
  a second source of truth that can drift from the one that actually triggers compaction.

## Decisions

1. **The meter is a pure function of the same budget, not a new model.** `src/core/context-meter.ts`
   (`contextMeter`) takes a resolved `capacity: number | null` and calls `contextBudget`, `truncationRisk`,
   `shouldCompact` and `usedPercentOf` directly. It does not redefine `0.9`, `0.85`, or the quarter-window
   response reserve. Alternative rejected: giving the meter its own percentage-of-window threshold, which
   would let the meter and the trigger disagree about when a conversation is nearly full.
2. **`null` capacity means `unknown`, never a guess, for both causes.** `selectedModelCapacity`
   (`src/core/model-catalog.ts`) already returns `null` for an unreported window and for any router-selected
   routing mode (`AUTO` included), so `contextMeter` does not take or re-derive a routing mode; it trusts the
   one function that already decides this. Alternative rejected: accepting a `RoutingMode` parameter and
   duplicating `isRouterSelectedMode`'s check inside the meter.
3. **Breakdown categories are a fixed, closed set** (`systemPrompt | tools | history | attachments | other`),
   not a free string. A free string would let a future caller invent a category the markup has no translated
   label for, silently rendering an untranslated or missing entry.
4. **The displayed percent is of the whole window; the compaction offer is decided against the narrower
   prompt allowance.** These are allowed to cross their respective thresholds at different moments: "used and
   total context" in the acceptance criteria reads as the whole window, while the compaction offer must stay
   bound to the exact number the trigger itself uses.
5. **Numbers are formatted with `String()` and never passed through the translator.** Every translated string
   is one grammatical sentence with numeric placeholders substituted in afterward, not fragments concatenated
   in a fixed order that would misorder in some locales.

## Consequences

- The meter and the auto-compaction trigger cannot disagree about "nearly full" as long as both keep calling
  `shouldCompact`; a future change to the threshold only has one place to change.
- The meter has no breakdown data source yet (`src/core/context-meter.ts` only carries through whatever the
  caller supplies). Wiring a real breakdown, mounting the markup in the composer, and the panel/host message
  round trip are left to a later wave (`docs/wiki/features/context-meter.md`, Known gaps).
- No new l10n bundle was generated this wave (see the build report's `localeKeysNeeded`), so the new strings
  exist in English only until a later change runs `npm run l10n:build`.
