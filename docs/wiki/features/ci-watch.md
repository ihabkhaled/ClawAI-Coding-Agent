# Watch CI and fix

> You name one pull request or branch. ClawAI waits for its checks, starts a fix run when they fail, and checks the new commit, until CI is green or a limit is reached.

## Why

- **Business:** the time between "opened" and "green" is where a finished change waits. Teams pay for that wait.
- **Product:** before, "Fix it" on a red check started one run and nobody looked at the result. Now the watch checks the commit that run pushed, and says plainly why it stopped.
- **Technical:** `gh pr checks` answers for "the pull request", which can change between two reads. The watch asks about one exact commit id.

## How it works

- Command **ClawAI: Watch CI and Fix Failures**, or "Fix it" on a pull request the agent opened (when the setting is on).
- `src/services/ci-watch-service.ts` is the loop, `ci-watch-source.ts` the `gh` and `git` reads, `src/core/ci-watch.ts` the pure decisions, `src/services/features/ci-watch-feature.ts` the commands and status bar.
- It waits until every check has finished. Green counts only when the same checks are green twice in a row. A commit whose checks were all skipped is not green.
- A fix run gets the end of up to 4 failed job logs, 8,000 characters each.
- It ends when CI passes, after 3 fix runs, after 120 minutes in total, or when the same failure comes back unchanged. Both limits are user settings.
- Stop: the notification, the status bar item, or **ClawAI: Stop Watching CI**. The running fix is cancelled too.

## How it fails

- `gh` missing, signed out or giving a partial answer: three errors in a row end the watch. An unreadable answer is never a pass.
- The branch moved, is not checked out at the failing commit, or has uncommitted changes: it stops and says so.
- A pull request from a fork is refused, because this checkout cannot push to it.
- Closing the window ends the watch. It is not resumed.

## Security

- Off by default. The settings are read from the user's own settings only. It needs a trusted folder, and a confirmation for every watch.
- Check names and logs are untrusted: hidden characters and secrets are removed, and the text is fenced as data.
- During a fix run, extra rules are held on `RuntimePolicyV2Adapter` (`holdRules`; a rule can only ask or deny). Pushing, and changing CI files such as `.github`, always ask a person, even in the autonomous mode; this comes on top of the protected-path approval. Merging and `--no-verify` are refused.
- Rules match what a call says it touches, so a script could still write a CI file. After every fix the pushed commit is compared with the one before: a changed CI file, a deleted test, or a newly skipped test or lint rule ends the watch and asks you to review. This last part is a pattern check, not a proof.
- The rules cover the whole window while a fix run is going or queued, so another run at that moment is held to them too.

## Not verified

- No test here was run by its author, and nothing was tried against a real GitHub repository.
- GitLab and other hosts are not supported.
