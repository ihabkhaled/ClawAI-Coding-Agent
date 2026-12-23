# Worktrees ready to run

> A new agent worktree can get the git-ignored files a project needs (after one approval), run the user's own set-up command, and be listed and cleaned up safely later.

## Business why

- A fresh worktree has no `.env.local`, no local settings and no dependencies, so the agent's first build fails and the user blames the agent. Rival agents (Roo Code and others) read a `.worktreeinclude` file for this; we match it with stricter safety.
- Source for the idea: [Roo Code worktrees](https://roocodeinc.github.io/Roo-Code/features/worktrees) (public documentation). Our version is our own code.
- Commercial value: _Unknown - ask the owner and record the answer._

## Product why

- Problem: worktrees are isolated copies of tracked files only. Ignored files (settings, caches, certificates for a test server) are exactly what a build needs.
- Who: anyone whose agent works in a session worktree (`runtime.worktree`) or runs parallel sub-agents with `isolation: "worktree"`.
- Before: the user copied files by hand into every worktree, and worktrees piled up in `.clawai/worktrees/` and in the extension's storage with no way to tidy them safely.
- After:
  - A repository may add a `.worktreeinclude` file at its top (same pattern syntax as `.gitignore`). Git itself matches the patterns, and only files that git ignores in both checkouts are considered.
  - The extension shows the list with sizes in one pick list. Nothing is copied before the user ticks and confirms. Secret-looking files (`.env`, keys, certificates, `.ssh`, credentials) are left out unless the USER setting allows them, and even then are never pre-ticked.
  - An optional set-up command (for example `npm ci`) runs inside the new worktree. It comes from the USER setting only and goes through the ordinary command approval.
  - **ClawAI: Manage Agent Worktrees** (`clawAI.manageWorktrees`) lists the agent's worktrees, shows why one must stay, and removes a finished one after a confirmation.

## Settings (all USER scope, machine scope in the manifest, off or empty by default)

- `clawAI.worktree.copyIgnoredFiles` (default `false`) - turns the copy offer on.
- `clawAI.worktree.copySecretFiles` (default `false`) - lets secret-looking files appear in the offer.
- `clawAI.worktree.setupCommand` (default empty) - program first, then one entry per argument. No shell reads it. Empty means none.

A repository's own `<workspace>/.vscode/settings.json` can never switch any of these on (read through `inspect().globalValue`), and nothing happens in an untrusted workspace.

## How it works

- `src/infrastructure/worktree-preparation.ts` is the meeting point: `git-agent-service.ts` (session worktrees) and `vscode-sub-agent-worktree-adapter.ts` (sub-agent worktrees) announce each new worktree; `src/services/features/worktree-setup-feature.ts` prepares it. A failed preparation never blocks the worktree.
- Copy: `src/infrastructure/worktree-file-copier.ts` lists candidates with `git ls-files --others --ignored --exclude-from=.worktreeinclude`, confirms with `git check-ignore` in both checkouts, refuses links at any depth, reads the exact file that was approved through one handle (size and time must still match), creates folders one segment at a time, and writes with exclusive create, so nothing existing is overwritten. Bounds are in `src/core/worktree-setup.constants.ts` (at most 200 files, 10 MB a file, 100 MB in all, 64 KB for the include file, 5,000 matches looked at).
- Question: `src/services/worktree-file-setup.ts`. An answer is reused in the same window only for the very same list (same files, sizes and times).
- Command: `src/services/worktree-setup-command.ts` sends it through `RuntimeToolDispatcher` as a `workspace.command` call, so the policy, approval card, hooks, sandbox and output redaction all apply. After it runs, files it changed that git does not ignore are reported, because they would count as the agent's own changes.
- Clean-up: `src/services/agent-worktree-service.ts` lists only direct children of the two folders the agent uses, so a worktree the user made is never offered. It keeps a worktree that is in use, locked, has uncommitted or untracked changes (asked in full, whatever the repository configuration says), has commits on no other branch and no remote, contains another repository, or cannot be read. The branch always stays.
- Links: `src/infrastructure/worktree-links.ts` finds every symbolic link and junction without entering one, refuses a folder that is not a real linked worktree (the `.git` file must point back), and removes links with `unlink` only. Only then does `git worktree remove --force` delete the folder. This matters on Windows: a recursive delete through a junction (for example a linked `node_modules`) has emptied the real folder before. The same unlinking runs before the agent's own `remove-worktree`.

## How it fails

- No include file, or one that is a link, too large, or not at the repository top: nothing is copied; the user is told once.
- A file changed or turned into a link between the question and the copy: skipped and named.
- Closing the pick list copies nothing, and the next worktree asks again.
- A set-up command that is denied, fails or times out: the user is told; the worktree stays usable.
- Anything in a worktree that cannot be read: it is kept, never removed.

## Security

- The repository can only propose files; the user decides every time. Secrets are off by default and never pre-selected.
- Containment is checked at both ends (real paths of source folder and target folder), links are never followed, existing files are never replaced, and git's own data and `.clawai/` are never copied.
- The set-up command is a USER setting, runs through the ordinary approval, and cannot be widened by repository content.

## Tests

In `tests/unit/`: `worktree-setup.test.ts`, `worktree-file-copier.test.ts`, `worktree-links.test.ts` (junctions at any depth, links to nothing, loops, a folder that only claims to be a worktree, locked worktrees), `agent-worktree-service.test.ts` (a linked `node_modules` is unlinked and the real folder survives), `worktree-file-setup.test.ts`, `worktree-setup-command.test.ts`, `manage-worktrees-command.test.ts`, `worktree-setup-feature.test.ts`. They use real git in throwaway folders where the behaviour depends on git.

## Not verified

- No run in a real editor window: the pick list, notifications and the confirmation dialog were tested with a mock of VS Code only.
- Junction behaviour was exercised on Windows by the test run; macOS and Linux symbolic links use the same code path but were not run on this machine.
- The `.worktreeinclude` description was read on 2026-12-23 from Roo Code's public page: `.gitignore` syntax at the repository top, and only files that match both the include file and git's ignore rules are copied. We follow that. That page lists whole folders such as `node_modules` and build output; ours is capped at 200 files and 100 MB, so a large dependency folder is left out and named (use the set-up command, for example `npm ci`, for dependencies). Negation patterns follow git's rules.

## Review when

- A `clawAI.worktree.*` setting or `clawAI.manageWorktrees` changes, or a limit in `src/core/worktree-setup.constants.ts` changes.
- The clean-up rules in `src/services/agent-worktree-service.ts` change.

Last verified: 2026-12-24 against version 1.148.0.
