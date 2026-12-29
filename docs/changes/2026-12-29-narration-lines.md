# Narration between tool rows, and row and tab fixes

Release 1.170.0, 2026-12-29. Requested by the owner (timeline redesign: "the new design is barely visible"; make it read like a clean chat), plus faults found in a review of 1.169.0.

## Why

- Business: a run that shows only tool rows looks mechanical, and a wrong or missing row makes a user approve or distrust the wrong call.
- Product: the model's sentence was already sent but drawn as a "Summary" activity, and the answer turn repeated its first line under the same label.
- Technical: approvals picked the newest open row, several argument shapes had no subject, and each redraw restarted the row clock.

## Before and after

- A turn that only narrates adds one plain line between the rows. The answer turn and an empty turn add nothing. The text is redacted in the host and drawn with `textContent`.
- Approval marks the call that asked (matched by call id). A sub-agent's call, which has no row, gets the old waiting line.
- Shell, command, HTTP and SSH rows show the command, URL, name or id. Paths and tooltips are redacted.
- A failed, denied or rejected row keeps the in-progress verb ("Deleting app.ts, Denied"). A non-zero exit keeps "Ran".
- A finished row keeps the time it took; the silence notice still counts.
- A finished answer is scrolled into view, unless the reader scrolled up.
- A sidebar prompt is shown in the tab it opens; a tab receives only its own runs; an ended interrupted-run card is not replayed.

## Alternatives considered

- New words for a failed call ("Could not delete"): 13 more translated strings per language; the state, colour and reason already say it failed.
- A label on the note message: `chat.js` would draw it a second time.

## Security

Narration and tool arguments are model output: text only, redacted in the host, with hostile-string tests.

## Known gaps

- Only models that call tools natively narrate; text-JSON models stay silent. Not verified: how often each provider sends the sentence.
- New rows still scroll into view while a run is going, also when the reader scrolled up (as before).
- Grouping, expandable output, diffs and the live line are later slices.

## Tests

Unit: `runtime-ui-projection`, `runtime-ui-narration`, `runtime-tool-rows`, `runtime-tool-rows-approval`, `tool-row`, `tool-timeline-panel`, `runtime-policy-v2-adapter`, `runtime-policy-v2-adapter.trust`, `approval-requested-hook`. Playwright: `tool-rows.e2e.ts`. The Linux gate (`npm run preflight`) and the editor lanes were not run.
