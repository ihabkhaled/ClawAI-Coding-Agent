# Goal mode in the panel

> State a goal, the checks that prove it is done, and three limits. The agent keeps working until the checks pass or a limit is reached.

**Free goals.** When charging is off or the chosen model is included in the plan, the goal says once that the spend limit
does not apply; the turn and time limits, always required, do. With automatic routing nothing is claimed.

## Why

- Business: people hand over longer work only when they know what it can cost and what "done" means.
- Product: a model says "finished" too early. Here the user's own checks decide, not the model.
- Technical: every turn is an ordinary agent run. There is no second engine and no second way to run a command.

## Before and after

- Before: the modules for goal mode existed, but nothing called them. The user had to write "continue" by hand.
- After: a **Goal mode** button above the composer and the command **ClawAI: Work Until My Checks Pass (Goal Mode)** (`clawAI.startGoalMode`), which opens a new conversation on the form.

## How it works

- Checks are one of two kinds, 1 to 12 in total:
  - **Command must succeed**: one program with its arguments, no shell. The editor runs it after every turn; exit code 0 passes.
  - **I confirm it myself**: asked only once every command passes. "Not yet" starts another turn, with an optional note.
- A check that passed is run again after every turn, so a later turn cannot quietly break it.
- Limits, all required (constants in `src/core/goal-loop.constants.ts`, not settings): turns (1 to 100), minutes (1 to 120), US dollars (0.01 to 100). There are no defaults.
- Spend is the connector credit the server took from the account, read after each turn and every 30 seconds. Where no wallet could be read at all, the token count (one micro-dollar each) holds the limit, so a paid goal always has one. Otherwise it is never worked out from a token count. When tokens were used and no cost was reported (calls included in a plan, or a server with credit charging off), the panel says the spend is unknown and shows the token count. The turn and time limits still hold.
  - Before 1.153.0 each token counted as one micro-dollar, which is not what anything cost. Changed 2026-12-25 at the lead's request.
- One goal at a time per window. Every open panel shows it, with Stop.
- Files: `src/services/features/goal-mode-feature.ts` (messages), `src/services/goal-mode-runner.ts` (the loop), `goal-mode-host.ts` (runs, conversation, spend), `goal-mode-check.ts` (commands), `src/core/goal-check.ts`, `src/core/goal-spend.ts`, `media/extras/goal-mode.js`.

## How it ends

- Checks passed; a turn, time or spend limit; Stop; the account or folder changed; a check was refused; the run was cancelled or refused in the chat; two failed turns in a row; the spend could not be read.
- Stop, a time limit and a spend limit cancel the current run; they do not wait for it.
- After a window reload the goal is over and a notice says so. The run that was in progress can still be resumed by ordinary run recovery, under its own run budget; no further turn is started.

## Security

- The checks are held by the editor. No tool reads or writes them, and the panel cannot change them after the start.
- A command check goes through the same tool dispatcher as the agent's commands: policy, approval card, the user's hooks, sandbox and redaction. A refusal ends the goal.
- The agent can still edit the files a check runs, such as a test or an npm script. The prompt tells it not to weaken them, but that is a request, not a guard. Review the changes.
- Check output is repository text. It is cut to its last 3,000 characters and quoted as data in the next prompt.
- Goal mode does not start in an untrusted workspace, without a folder, in Plan mode, or on the older chat protocol.
- An unreadable spend ends the goal instead of counting as zero.

## Known limits

- The spend limit cannot count a cost the server does not report. The server does not give the client a price for a call included in a plan.
- Spend covers the whole account, so other use at the same time counts too. The last step can go over the limit, because a cost is known only after it was made.
- In a mode that asks before commands, each command check asks after every turn.

## Not verified

- The goal unit tests (`goal-*.test.ts`, `run-goal.test.ts`) passed on 2026-12-24. Not run: type check, lint, a real editor and a live backend. No screen reader or right-to-left check was made.

## Review when

- A limit in `src/core/goal-loop.constants.ts` changes.
- Goal mode starts in the command line or the SDK.

Last verified: 2026-12-24 against version 1.148.0.
