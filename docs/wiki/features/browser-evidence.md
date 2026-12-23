# Browser evidence report

> After the agent checks a page in its browser, the conversation shows one report: what it did, what it saw and what went wrong. You can comment on a step or a screenshot and send the comment back.

## Why

- Business: "the agent tested it" is only worth something if the user can see the test. Backlog item 15 (`../../plans/2026-12-05-feature-backlog.md`).
- Product: screenshots and errors were only in tool output that the model reads. Pointing at a wrong button meant describing it in words.
- Technical: the report, store, capture and view modules existed since 2026-12-05 and nothing called them.

## Before and after

- Before: browser steps appeared as tool calls. Screenshots stayed on disk for ever and were never shown.
- After: a **Browser check** section above the message box lists the steps with new console and network errors, failed steps with the reason, and screenshots on request. **Send to the conversation** starts an ordinary agent turn in the conversation the check ran in, with the screenshot when the model can read images.

## How it works

- `RuntimeToolRouter` passes each `workspace.browser` call through `browser-evidence-tap.ts`. Runtime events carry only a receipt, so they could not be used.
- `browser-evidence-recorder.ts` builds one report per run, listens to the agent's pages for errors, and copies each screenshot at once, because a later step may reuse its file name. A sub-agent's steps are filed under the run that started it.
- The report is written when the browser closes and again when the run ends, under the same id.
- `browser-evidence-panel.ts` answers the panel; `media/extras/browser-evidence.js` draws it.

## Limits and retention

- 200 steps, 50 screenshots of at most 5 MB, 300 console and 300 network errors in a report; 30 reports on the computer.
- `clawAI.browserEvidence.retentionDays` (1 to 30, default 7, user settings only). Expired folders are deleted at start, after each report and every six hours.
- **This also deletes the browser's own session folders**, so a PDF, trace or download the agent's browser saved there goes too. They were never deleted before.

## How it fails

- A report that cannot be written is a warning in the ClawAI log. The browser check itself is never changed or failed.
- A missing or changed screenshot shows "no longer available".
- A comment is stored only when a turn can start; otherwise the reason is shown and the text stays in the box.

## Security

- Page text, addresses and errors are untrusted: hidden characters are removed, secrets redacted, and everything is drawn with `textContent`. Network addresses keep origin and path only.
- Screenshots stay under the browser's own folder, are checked against their hash and the PNG signature, and reach the panel as `data:` images, which the existing content security policy already allows.
- The panel can open only reports listed for this workspace.
- With zero data retention on, nothing is recorded, and an unfinished report is deleted.
- **Pixels are not redacted.** A secret visible on the page is visible in the screenshot, and is sent to the model if you comment on it.

## Not verified

- No test, type check or lint was run by the author, and no real browser or VS Code window was used.
- The command line's `browser.page` tool has no panel and makes no report.
- A page that opens in a popup is not listened to for errors.
