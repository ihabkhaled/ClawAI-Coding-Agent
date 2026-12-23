# Review my changes

> One command has read-only reviewers check your uncommitted work, or your whole branch, before you push. What they
> find appears in the Problems panel.

## Why

- Business: backlog item 7 (`docs/plans/2026-12-05-feature-backlog.md`), value High, security risk Low.
- Product: a second look is cheapest before the push. Until now a review had to be asked for in the chat, showed no cost
  first, and listed its findings away from the code.
- Technical: the reviewers, the diff reader and the sub-agent lane already existed for the `runtime.review` chat tool.
  The command reuses them.

## Before and after

- Before: the review modules of 2026-12-05 were tested, but nothing called them.
- After: **ClawAI: Review My Changes** asks what to review, shows the size, the reviewers, the model and its cost class,
  and starts only when you confirm. Cancel in the progress notification stops it.
- Each finding has a file, a line and a severity. Its quick fix menu offers **Send this finding to a fix run** and
  **Dismiss this finding**. **ClawAI: Clear Review Findings** removes them all. A new review replaces the old findings.

## How it works

- `src/services/features/review-my-changes-feature.ts` wires it; `register-review-my-changes.ts` holds the commands.
- `src/services/review-diff-source.ts` reads the change through `GitAgentService`. "Uncommitted" is measured from `HEAD`.
  "Branch" is measured from the commit where the branch left its base, so newer work on the base does not appear. Both
  include uncommitted edits and files Git does not track yet.
- The reviewers use the model picked in the chat. With automatic routing the router picks, and the dialog says the cost
  depends on that choice. The token and tool numbers are upper limits, not a forecast.
- `REVIEW.md` in the folder root may hold one line, `focus: security, tests`. It can only remove reviewers.

## When it fails

- Not a trusted workspace, or an agent is running: it refuses before reading anything.
- No shared commit with the base, not a Git repository, or no credit: the reason is shown.
- A reviewer that did not finish: the result says the review is incomplete, never that it is clean.
- A change over 1 MiB: the dialog says only part of it is reviewed.

## Security

- Every reviewer is capped at risk level R0 with an empty write set. It cannot edit files or run commands.
- Files with credential-shaped names are removed from the diff with their content, and the dialog counts them.
- The diff is marked as data in the reviewer's prompt. A finding sent to a fix run goes through `buildFixRunRequest`,
  which quotes it as untrusted text, and the run asks for approvals as usual.
- The finding commands accept only the identity of a finding that is still shown.

## Not verified

- No test, type check or lint was run when this was written. No real editor, backend or model has run a review.
- Translations were not reviewed by native speakers.

## Known gaps

- Files whose names Git has to quote (for example accented letters, by default) are counted as left out, not reviewed.
- With `diff.noprefix` or `diff.mnemonicPrefix` set in Git, files are counted as left out for the same reason.
- Starting an agent that uses sub-agents during a review fails, because the two share one sub-agent lane.
