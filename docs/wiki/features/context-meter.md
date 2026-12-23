# Context meter

> A line above the message box shows how full the selected model's context window is, what is using it, and
> offers to summarize at the same point the compaction trigger does.

## Why

- **Business:** backlog item 4 ([feature backlog](../../plans/2026-12-05-feature-backlog.md)): Claude Code shows context usage and
  this agent did not. High user value, low security risk.
- **Product:** a person could not tell what was filling a conversation, or why a model showed no total, until
  the server dropped the oldest messages.
- **Technical:** the budget and compaction rules already existed; a second set of thresholds would drift
  ([ADR 0012](../../adr/0012-context-meter-reuses-the-compaction-budget.md)).

## Before and after

- Before: only the token chip in the status row (`total / window tokens`), and tested meter code nothing called.
- After: the chat extra `context-meter` shows a bar, "{0} of {1} tokens used", a "nearly full" or "full" label,
  an expandable list of what uses the space, and a "Summarize and continue" button at the compaction threshold.
  It stays hidden until the conversation has used tokens.

## How it works

- `media/extras/context-meter.js` reads the used total from the token chip (`#tokenCount`) and never counts it
  again, so the two show the same number. It sends that total, plus the byte size of the messages and answers on
  screen, to the host at most every 250 ms.
- `src/services/features/context-meter-feature.ts` checks the message and answers with a reading built by
  `src/core/context-meter-message.ts`. The window comes from the host's model catalogue, never from the panel.
- **Unknown stays unknown.** AUTO and the other router modes say to select a model; a chosen model with no
  reported window says so. Neither shows a bar or a total.
- **What takes the space:** your messages and the answers (estimated at 4 bytes per token) and the rest, which is
  the total minus those two: files, tools, instructions and earlier messages sent again. Nothing reports those
  separately, so they are one row. If the text alone is larger than the total, no split is shown. A last row shows
  the room kept free for the next answer.
- **Summarizing** is offered by `shouldCompact` (`COMPACTION_THRESHOLD`), the trigger's own rule. The button runs
  the existing compaction for the conversation it was pressed in, without a second question, like accepting the
  inline offer. While the inline offer is on screen the button is hidden.
- No percent is written: the inline offer's percent is of the prompt allowance, so a percent of the whole window
  next to it would look like a contradiction.
- Accessibility: `role="meter"` with `aria-valuetext`, state in words as well as colour, a native `<details>`,
  logical CSS properties. The meter is not a live region because the token chip already announces the total.

## How it fails

- A malformed message is ignored. A late reading for another conversation or an older total is dropped.
- Summarizing while an answer is running is refused with a notice; an error shows in the panel and the button
  works again. The original conversation is always kept.
- If the feature is not registered, the meter stays hidden.

## Security

- The host accepts a strict message shape only and summarizes only a conversation in the account's history or open
  in a panel. Text is written with `textContent`. No setting, tool, network call or file access was added; the
  button spends tokens exactly as the existing compaction does.

## Tests

- `tests/unit/context-meter.test.ts`, `context-meter-message.test.ts`, `context-meter-markup.test.ts`,
  `context-meter-feature.test.ts`, and `context-meter-script.test.ts` (the panel script against a small fake page).

## Not verified and known limits

- The five unit test files above passed on 2026-12-24. The meter has not been looked at in a real editor, with a screen reader or in
  a right-to-left language.
- The used total is the newest reported count (`contextTokensInUse` in `media/chat.js`), because each request already
  sends the earlier messages again. Until 1.148.0 the panel added every step up, so a short run read as a full window.
  The total sent is in the chip's tooltip ("{0} tokens sent in total, because every step sends the conversation again"); the decision is [ADR 0022](../../adr/0022-the-context-meter-shows-what-the-window-holds-not-what-every-step-sent.md); `tests/playwright/context-warning.e2e.ts` covers both numbers.
- The Playwright page (`scripts/serve-webview-fixture.mjs`) does not load the extras, so no browser test covers it.

## Review when

- The compaction threshold, the token chip or `contextTokensInUse` in `media/chat.js` changes.
- A router mode starts reporting a window.

Last verified: 2026-12-24 against version 1.148.0.
