# Automatic pull request review

> While VS Code is open, ClawAI can notice pull requests that wait for your review, read them, and show you what looks wrong. Off by default. It never approves, merges or runs anything.

## Why

- Business: review waiting time is where finished work sits. A first pass that is ready when you open the pull request shortens it.
- Product: the reviewer wants real defects at real lines, not a wall of guesses, and wants to stay the one who speaks on GitHub.
- Technical: a pull request is text written by somebody else. A review that can run tools on it is a way in, so this one has no tools.

## Before and after

- Before: you had to open a pull request yourself and ask for a review. The panel tool could not read Actions runs, deployments, issues or releases.
- After: with the setting on, you are offered a review once per commit. **Check Pull Requests Waiting for Me** (`clawAI.reviewPullRequests`) lists what waits. In the panel, the command line and the SDK the agent can also read `runs`, `jobs`, `logs`, `deployments`, `issues` and `releases`.

## Settings (the first three are user settings only)

- `clawAI.pullRequestReview.enabled` (off): look for pull requests and offer a review.
- `clawAI.pullRequestReview.autoStart` (off): start the review by itself. It uses your model allowance.
- `clawAI.pullRequestReview.maxAutomaticPerDay` (10, from 1 to 200, application scope): the most reviews that start by themselves per day on this computer; after that they are offered.
- `clawAI.pullRequestReview.intervalMinutes` (15, from 5 to 240).

## How it works

1. `gh pr list` runs in the selected folder with your own `gh` sign-in: requests for your review, and pull requests you reviewed before. One of the second kind counts only when its commit changes after ClawAI first saw it. Drafts are skipped.
2. A review reads the description and the diff, and checks before and after that the head commit is the listed one.
3. One question goes to the selected model, with the changed lines numbered.
4. Each finding must name a file, a line and the code on that line, as shown to the model. Anything else is dropped and counted.
5. Findings go to the Findings view. **Post to GitHub…** shows the exact comment and posts it only after you agree, always as a plain comment.

Code: `src/core/pull-request-diff.ts`, `src/core/pull-request-review.ts`, `src/services/pull-request-review-service.ts`, `src/services/features/pull-request-review-feature.ts`, `src/sdk/pr-repository.ts`. Limits: at most 30 pull requests listed, 50 findings, 300 remembered records, a 2,000-character description
(`src/core/pull-request-review.constants.ts`).
Tests: `tests/unit/pull-request-review.test.ts`, `tests/unit/pull-request-review-service.test.ts`, `tests/unit/pull-request-review-feature.test.ts`,
`tests/unit/g2-pull-request-review-daily.test.ts`, `tests/unit/pull-request-diff.test.ts`, `tests/unit/sdk-pr-repository.test.ts`.

## How it fails

- `gh` missing, signed out or offline: the wait doubles, up to two hours. After six failures in a row the watch stops and says so; running the command starts it again.
- The branch moves, the account or workspace changes, or the answer is not a list: nothing is reported, and the message says why. An unreadable answer is never called a clean review.
- A failed review is not retried by itself. The command offers it again.
- A diff over 80,000 characters is read in part. The message counts the files that were not fully read.

## Security

- The settings are read from user settings only, so a repository cannot turn them on. Nothing runs in an untrusted folder.
- The pull request is quoted between two unguessable markers. Hidden characters are marked and secrets removed first. Credential files are never sent.
- Diff lines are counted against their hunk header, so an added line that looks like a file header cannot move a finding to another file.
- The review code has no way to write to GitHub. The comment path can only send the verdict `comment`.
- GitHub reads use fixed arguments. Deployments use a pinned `GET`, and a deployment's payload is never passed on.
- A review does send the changed lines to the selected model.

## Not verified

- The tests were not run again for this review (docs only).
- Nothing here has run against the real GitHub or a real model. There is no measurement of how good the findings are.

## Review when

- A `clawAI.pullRequestReview.*` setting or the command is added, renamed or changes its default.
- `src/core/pull-request-review.constants.ts` changes a limit.

Last verified: 2026-12-24 against version 1.148.0.
