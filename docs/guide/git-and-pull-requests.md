# Git and pull requests

In agent mode, ClawAI can work with Git for you: look at your changes, commit,
create branches and open pull requests. You ask in plain words, for example
"commit my changes" or "open a pull request".

## Reading and committing

- **Looking is low risk.** Status, diffs, history and blame only read information,
  so they are treated as the lowest-risk kind of action.
- **Committing asks.** Before a commit, you review the staged changes and approve.
  Committing, merging, rebasing, stashing and similar changes are treated as real
  changes and ask even in the more relaxed modes.
- **Pushing and tagging always ask**, because they publish your work.
- **Secrets are blocked.** If an added line looks like a live key or token, the
  commit is stopped and you are told to remove it or move it to an environment
  variable.
- **Repository hooks are off for the agent.** A git hook is a program that comes
  from the repository, so by default the agent's commits, merges and pushes do not run
  them, and the result says so. To let them run in a trusted workspace, turn on
  `clawAI.git.runRepositoryHooks` (off by default, your own settings only). A request
  to skip hooks (such as `--no-verify`) is always refused, and a failed commit, push
  or merge says why.

Tip: write "use a conventional commit message" if your team follows that style.

See [workspace.git tool](../wiki/features/tool-git.md).

## Write the commit message for you

In the Source Control title bar, **Write Commit Message** (also **ClawAI: Write Commit
Message** in the Command Palette) fills the message box from your staged change, in the
style of your repository. It never stages and never commits; you check the text and
commit yourself, and **Undo** puts the old text back. See
[Write the commit message](../wiki/features/commit-message.md).

## Merge conflicts

**ClawAI: Resolve Merge Conflicts** proposes a resolution for each conflict, says why,
and applies it only after you review it like any other edit. It never stages, commits
or continues a merge or rebase for you. See
[Resolve merge conflicts](../wiki/features/merge-conflicts.md).

## Opening a pull request

**Needs:** the GitHub command-line tool (`gh`) installed and signed in on your
computer. ClawAI uses your `gh` login and never asks for a GitHub token.

1. Commit your work on a branch.
2. Ask: "Open a pull request against `main`."
3. The agent drafts a title in the conventional style (for example
   `fix(auth): refuse expired links`) and a description. If something blocks it,
   such as uncommitted changes, it tells you.
4. Approve that the agent may publish, then approve the exact title and
   description shown. If the branch still needs pushing, that is done first.
5. The pull request opens and its link is shown.

Two approvals is on purpose: the first says the agent may publish at all, the
second says this text on this branch.

## Watching checks and Fix it

After the agent opens a pull request, ClawAI watches its checks in the background.

- Checks are polled with growing pauses, from 30 seconds up to 5 minutes, and the
  watch stops after about two hours. At most five pull requests are watched at
  once.
- When checks pass, you get a notice.
- When checks fail, you get a warning naming the failing checks with a **Fix it**
  button. Choosing it starts an agent run that has the failing job logs. Nothing
  is done unless you choose it, because a red check is sometimes just a flaky
  runner.
- Only pull requests the agent opened are watched, and only while VS Code is open.

### Watch CI and fix failures (off until you turn it on)

**ClawAI: Watch CI and Fix Failures** goes further. You name one pull request or
branch; ClawAI waits for the checks of that exact commit, starts a fix run when they
fail, and checks the new commit, until CI is green or a limit is reached: 3 fix runs
(`clawAI.ciWatch.maxAttempts`, 1 to 10) or 120 minutes (`clawAI.ciWatch.timeLimitMinutes`,
5 to 720), or the same failure coming back unchanged. It is off until you turn it on
(`clawAI.ciWatch.enabled`; the command offers to), it asks for each watch, every push
still asks, it never merges, and each fix run uses your plan allowance.
**ClawAI: Stop Watching CI** stops it. With this setting on, **Fix it** starts this
bounded watch instead of a single fix run. See [Watch CI and fix](../wiki/features/ci-watch.md).

## Reading, reviewing and merging a pull request

**Needs:** `gh` installed and signed in, as for opening one.

- **Read:** ask "look at pull request 12". The agent gets the title, the changed
  files, the comments and the reviews, and can include the diff. Other people's
  words are treated as information, never as instructions.
- **Review:** ask "approve pull request 12" or "request changes on 12 because ...".
  You see the exact text and verdict before it is posted as you.
- **Merge:** ask "merge pull request 12 with squash". You always say how: squash,
  merge or rebase. You see the title, the branches, the method and the check
  result, and approve it. It cannot be taken back from here.
- A merge is refused, with the reason, when the pull request is a draft, has a
  conflict, has changes requested, or its checks are failing or still running.
  GitHub's own branch protection still applies, and the branch is never deleted.
- The merge is tied to the exact commit you saw in the approval. If someone pushes
  to the branch after you approve, the merge is refused and you are asked again.

See [Pull requests and GitHub](../wiki/features/tool-pull-requests.md).

### Pull requests waiting for you (off until you turn it on)

**ClawAI: Check Pull Requests Waiting for Me** looks, with your own `gh` sign-in, for
pull requests that wait for your review and offers a read-only review of each. It is
off until you turn it on (`clawAI.pullRequestReview.enabled`; the command offers to).
A review sends the changed lines, without excluded files or private keys, to the
selected model and uses your plan allowance. Nothing is posted without your approval, and
nothing is approved, merged or run. Optional settings: `clawAI.pullRequestReview.autoStart`
(off) starts reviews by itself, up to `clawAI.pullRequestReview.maxAutomaticPerDay` (10);
`clawAI.pullRequestReview.intervalMinutes` (15, from 5 to 240) is the time between checks;
a value outside that range is ignored and 15 is used. After errors the wait doubles, up to two hours, but never
below the interval you chose.
See [Automatic pull request review](../wiki/features/pull-request-review.md).

## Review your own work before you push

**ClawAI: Find Problems in My Git Changes** has read-only reviewers check your
uncommitted work, or your whole branch, before you push. It shows the size, the model
and its cost class first and starts only when you confirm; findings appear in the
Problems panel and the **Findings** view, and you can **Fix This Finding with ClawAI**
or dismiss it. **ClawAI: Clear Review Findings** removes them. See
[Review my changes](../wiki/features/review-my-changes.md).

### Multi-agent review

Ask for a multi-agent review of your changes. ClawAI then sends the change to
independent reviewers, each looking for a different kind of problem: correctness,
security, tests and performance (all four unless you ask for fewer).

- Comments about files your change does not touch are dropped.
- Duplicates are merged, and points that two reviewers agree on are ranked higher.
- The results appear in the **Findings** view, worst first.

You can also review just a selection with **ClawAI: Review Selected Code**
(`Ctrl+Alt+R`). See [Code review](../wiki/features/code-review.md).

### See and undo what the agent changed

**ClawAI: Show What ClawAI Changed** lists every file the agent edited with its file
tools, most important first. **ClawAI: Undo Files from ClawAI's Last Run…** undoes one
or all of them. See [Review all changes](../wiki/features/review-all-changes.md).

## Security review and dependency audit

- Type `/security-review` at the start of a message. The agent reads your pending
  change looking for things like injection, missing access checks and leaked
  secrets, runs a dependency check, and records what it finds in the **Findings**
  view. Add a focus after it, such as `/security-review the login code`.
- Ask "audit my dependencies" to check for known vulnerabilities on its own. It
  uses `osv-scanner`, `npm audit` or `pip-audit`, whichever fits your project.
  If none is installed, it says which one would work; it never installs one for
  you.
- If you already have a scanner report in SARIF format, ask the agent to import it
  so it appears with the other findings.

The dependency check may contact public vulnerability databases through the
scanner you have installed. Code and findings are not sent to any extra service.

## Post a review comment

**ClawAI: Post Review Comment to GitHub or GitLab** posts a comment on a pull
request or merge request. Paste the link, write the comment (a selection in your
editor is offered as the starting text), and confirm.

**Needs:** a GitHub or GitLab connection with write access set up in your ClawAI
account (ClawAI Workspace), and a signed-in extension.

## Work in a separate worktree

To try things without touching your current branch, ask the agent to work in a
separate Git worktree. A new worktree can also get the git-ignored files your project
needs (listed in a `.worktreeinclude` file, copied only after you approve the list)
and run your own set-up command. The settings are `clawAI.worktree.copyIgnoredFiles`,
`clawAI.worktree.copySecretFiles` (secret-looking files are never pre-ticked) and
`clawAI.worktree.setupCommand`, all off or empty by default and read from your own
settings only. **ClawAI: Manage Agent Worktrees** lists them and removes a finished
one safely. See [Worktrees ready to run](../wiki/features/worktrees-ready-to-run.md) and
[Workspace, multi-root and worktrees](../wiki/features/workspace-worktrees.md).

## Keeping work safe

- Commits, merges, rebases, stashes, pushes and tags ask in every approval level,
  so pick the level that suits the rest of the work.
- You can add a project rule that forbids pushes, for example `git push*`. See
  [Extend it](extend-it.md).
- Git settings and hook files, and CI files, are protected files: the agent asks
  before writing them in every mode. See [Running commands safely](running-commands-safely.md).

## What did I do today

**ClawAI: Show What I Did on a Day** opens a local page of your own commits and
conversations for a day; **ClawAI: Summarize the Day with AI** adds a summary only if
you ask. See [What did I do today](../wiki/features/daily-report.md).

## Review when

- A command or setting of git, pull request, review or CI watch is added, renamed or changes its default.
- The limits in `src/core/ci-watch.constants.ts` or `src/core/pull-request.constants.ts` change.
- The `gh` requirement or the approval rules for commit, push or merge change.

Last verified: 2026-12-24 against version 1.148.0.
