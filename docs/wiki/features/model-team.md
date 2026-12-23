# Model team

> After an agent run, one or two other models can review the change. Your own model decides on each remark, and you
> decide what happens next. Off by default. Ledger rows M-01 to M-06.

## Why

- Business: ClawAI gives one account access to many models. This lets a user put a second one to work, on their own
  meter and inside limits they set.
- Product: a model that wrote a change is a poor judge of it. A different model may notice something else. **No quality
  gain is claimed**: the comparison of one, two and three models (M-07) has not been done.
- Technical: helpers get text and give text. They have no tools, so a wrong or hostile answer cannot change a file.

## Before and after

- Before: the agent could ask one other model a question (`workspace.advisor`), without a budget or a decision log.
- After: **ClawAI: Set Up Second-Opinion Models** (`clawAI.modelTeam.setUp`) picks up to two helpers from the signed-in catalogue, shows each cost class, says
  that everything uses the user's own meter, and asks once per provider before code goes there.

## How it works

1. A completed runtime run that changed the working tree starts a review. **ClawAI: Ask Other Models to Check My Git Changes** (`clawAI.modelTeam.reviewNow`)
   starts one by hand.
2. The brief is the start of the request (160 characters), the changed paths, and the uncommitted diff with new files,
   cut at 60,000 characters. It covers everything uncommitted, including changes made before the run.
3. Helpers are asked at the same time and do not see each other's answers. They answer in JSON checked with zod. A
   finding about a file outside the change is dropped.
4. The primary (the currently selected model, or AUTO) accepts, rejects or defers each finding with a reason. A finding
   with no usable decision is deferred.
5. With two rounds allowed, helpers see the decisions once and may add only what is new.
6. The panel shows the result. **ClawAI: Open Model Team Decision Log** (`clawAI.modelTeam.openLog`) holds the last 20 reviews of the workspace. Accepted fixes go into
   the message box; nothing is sent or edited until the user sends it.

Other commands: **Turn Off Model Team** (`clawAI.modelTeam.turnOff`) and **Stop Sending Code to Second-Opinion Models** (`clawAI.modelTeam.withdrawConsent`). Switch: `clawAI.modelTeam.enabled` (default false), helpers `clawAI.modelTeam.helpers` (default none).

Limits, per review, user settings only: `clawAI.modelTeam.maxCalls` (2), `maxTokens` (120,000), `maxRounds` (1, at most
2), `maxSeconds` (300). Room is reserved before each call, with enough kept back for the primary to judge, and
corrected afterwards. A failed call still counts its question.

Files: `src/core/model-team*.ts` (budget, brief, answers), `src/services/model-team*.ts` (review, consent, log, setup),
`src/services/features/model-team-feature.ts`, `src/webview/extras/model-team-extra.ts`, `media/extras/model-team.*`.

## How it fails

- A helper that errors, times out or answers in another shape is noted; the others go on. The agent run is already
  finished, so it cannot be failed by this.
- At a ceiling no further helper is asked. Findings that could not be judged are marked as deferred for that reason.
- Token counts are estimates from text length, because a helper question does not report its usage. A model that
  ignores the requested length can pass the token ceiling once, by the size of that one answer.
- A subfolder of a repository, or a repository with no commit, is not reviewed.

## Security

- Settings are read from the user's own settings only. A repository cannot turn this on, add a helper or raise a limit.
- Nothing runs in an untrusted workspace or when signed out. An account change stops the review and drops the result.
- Withheld whole: credential-shaped paths, paths the exclude setting covers, files whose name git had to quote, and
  files that show part of a private key. New links, binary and large files are named without their content. Known secret formats in the rest are masked. Masking is pattern based, so
  an unusual secret can get through; the consent question says so.
- The diff and the findings are marked as data in the prompts. That reduces prompt injection and does not rule it out.
- Each question is stored in the user's ClawAI account as an archived conversation. Under zero data retention the
  decision log stays in memory only.

## Not verified, not built

- The unit tests (`tests/unit/model-team-*.test.ts`, six files) passed on 2026-12-24. No editor check and no live model call has been made.
- M-07 evaluation. Patches by helpers in separate worktrees (part of M-03). A risk-adaptive mode. Advice before or
  during a run. Reviews of legacy (non-runtime) runs start by hand only.
- With AUTO the router may pick the same model for the primary as for a helper; the extension cannot see that.

## Review when

- A limit, the brief size or the withheld-file rules change.
- The comparison of one, two and three models (M-07) is done.

Last verified: 2026-12-24 against version 1.148.0.
