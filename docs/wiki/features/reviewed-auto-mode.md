# Reviewed auto mode

> A second model answers the ordinary approvals for you. You switch it on, you pick the model, and everything that matters still comes to you.

Part of the [feature pages](README.md). See also [permission modes and approvals](permission-modes-approvals.md).

## Why

- **Business:** people who are asked too often stop reading the question. Fewer, more serious questions make a yes mean something.
- **Product:** a long task no longer waits for a click on every file edit and test run.
- **Technical:** the policy already knows which questions are ordinary. Only those are offered to a reviewer, in one place, behind the policy.

## Before and after

- **Before:** every call the policy asks about shows an approval card.
- **After (only when switched on):** an ordinary call goes to the reviewer first. It is approved, blocked, or left to you with the usual card.

## How it works

1. The policy decides first (`RuntimePolicyV2Adapter`). A denied call is denied; an allowed call runs. Only "ask" goes on.
2. `src/core/auto-review-eligibility.ts` decides in code whether a model may be asked at all.
3. `AutoReviewer` (`src/core/auto-review.ts`) sends the exact call to the chosen model as data and accepts one strict JSON answer.
4. The answer is journaled as an approval receipt with `decidedBy: "reviewer"` and shown as a notice, in the status bar counter and in **ClawAI: Show Who Approved What** (`clawAI.reviewedAutoMode.showDecisions`). **ClawAI: Stop Letting Another Model Approve** (`clawAI.reviewedAutoMode.turnOff`) turns it off. Settings: `clawAI.reviewedAutoMode.enabled` (default false), `clawAI.reviewedAutoMode.model` (default empty) and `clawAI.reviewedAutoMode.maxQuestionsPerDay` (default 200). The 45 second answer limit is the constant `AUTO_REVIEW_TIMEOUT_MS`, not a setting.

To start it: **ClawAI: Let Another Model Approve Routine Actions** (`clawAI.reviewedAutoMode.turnOn`), choose a model, and confirm. The confirmation names the model and says each review uses your own plan and credit. Another model or another account needs a new confirmation.

### What the reviewer may answer

- File reads, edits, copies, renames and new files inside the workspace.
- Read-only git commands, staging and unstaging.
- Plain build, test and lint commands from a fixed list of programs, with no environment variables, input, shell or background run.

### What always comes to you

- Project, organization and run rules that say "ask"; Strict mode; anything of the highest risk.
- Protected files, build and package files, scripts, and anything outside the workspace.
- Every delete, commit, push, publish, sign-in, payment, database, container, browser, web, SSH, MCP and script call.
- Anything holding a secret or encoded content. It is not sent to the reviewer.
- Any tool added later, until someone adds it to the list.

## How it fails

- Error, no answer in 45 seconds, an unreadable answer or "unsure": you are asked.
- A call too long to show whole is never cut. You are asked.
- Stopping the run stops the review. A late yes is ignored.
- A blocked call is refused, and the same call is not reviewed again: the next time you are asked.
- After 3 blocks in a row, or 10 in all, every question comes to you until you approve one that was held back.

## Security

- The setting is read from user settings only. A setting alone starts nothing: the confirmation is stored outside the settings.
- The call is one line of JSON between markers with a random id. The answer must carry that id, so text inside a call cannot answer for the reviewer.
- The reviewer's words are shown as plain text and never given to the agent.
- The reviewer is a model and can be wrong. A project's own test script can do anything; the reviewer sees the command, not what the script does. The command sandbox is the protection there.
- A blocked call changed slightly counts as a new call. The limit on blocks bounds such retries.

## Tests

`tests/unit/auto-review.test.ts` (rails and abuse cases), `tests/unit/runtime-auto-review-gate.test.ts` (policy and journal) and `tests/unit/reviewed-auto-mode-feature.test.ts` (setting, confirmation, counter).

## Not verified

- The three unit test files passed on 2026-12-24. No type check or lint was run for this page.
- No live round with a real reviewer model, so how often real models approve wrongly is unknown.
- The headless CLI and the SDK do not have this mode.

## Review when

- The list of calls a reviewer may answer changes.
- A reviewer limit or the 45 second timeout changes.

Last verified: 2026-12-24 against version 1.148.0.
