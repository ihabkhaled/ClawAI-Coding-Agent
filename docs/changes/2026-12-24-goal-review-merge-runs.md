# 2026-12-24: goal mode, "Review my changes" and merge conflict help do start

**Question:** a note said these three commands may start no run.

**Answer:** on 1.151.0 all three reach the server. Each was run from the command palette of a real editor (Linux
container, virtual display) against the fake backend, with no account and no paid call.

| Command                               | What happens after the command                                                               | What the fake backend received                       |
| ------------------------------------- | -------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| Work Until My Checks Pass (Goal Mode) | Opens a new conversation on the goal form. The run starts when you press **Start goal mode** | One agent run; "Goal reached" after `node --version` |
| Find Problems in My Git Changes       | Asks what to review, then asks you to confirm the cost                                       | Four reviewer runs, one for each dimension           |
| Resolve Merge Conflicts               | Asks you to confirm the number of questions                                                  | One model question for the one conflict              |

Merge conflict help asks a plain model question, not an agent run. That is by design: it needs no tools.

**Before:** when every reviewer failed (for example signed out, or the server refused the run), the warning began
"Review found 0 finding(s)", which reads like a clean result, and gave no reason.

**After:** it says "The review did not run: no reviewer could finish. Reason: ..." with the first reviewer's reason.
A review where some reviewers finished is unchanged.

**Why the old tests could not settle it:** they replaced the part that starts the work.
`tests/unit/review-merge-starts-run.test.ts` keeps the real command handlers, sub-agent lane and model helper, and
counts what is sent. `tests/vscode-e2e/goal-review-merge.e2e.ts` does the same in the real editor, with goal mode.

**Not covered:** a real ClawAI server and real models, Windows and macOS editors.
