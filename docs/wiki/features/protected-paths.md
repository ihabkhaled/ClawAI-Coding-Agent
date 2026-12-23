# Protected files

> The agent always asks before it writes a file that can run code later or change what the agent itself may do.

## Why

- Business: a page or a repository can hide instructions for the agent. One silent write to an editor task, a git hook or a CI file turns that into code on a developer's machine or in a company's pipeline.
- Product: people choose Autonomous Scoped (called Full access in older notes) to stop answering routine questions. This is not a routine question, so it is asked even there, and it stays rare. Reviewed Auto Mode does not answer it either: it comes to you.
- Technical: a mode, a trust list or an earlier yes answers "may it edit files". It cannot answer "may it change the rules".

## Before and after

- Before: in Auto Edit and Full, writing `.vscode/tasks.json` or `.husky/pre-commit` was an ordinary edit and ran without a question.
- After: it is asked in every mode, with the file named first on the card. Plan still refuses it. The SDK and the headless CLI refuse it when there is nobody to ask.

## What is protected

- Editor: `.vscode/`, `.devcontainer/`, `.devcontainer.json`, `*.code-workspace`, `.cursor/`.
- Agents: `.clawai/`, `.claude/`, `.mcp.json`.
- Git and hooks: `.git/`, `.gitconfig`, `.gitmodules`, `.gitattributes`, `.husky/`, `.githooks/`, lefthook, lint-staged and pre-commit files.
- CI: `.github/workflows/`, `.github/actions/`, and the files of GitLab, CircleCI, Buildkite, Azure, Bitbucket, Jenkins, Travis, Drone, Woodpecker, AppVeyor, Gitea and Forgejo.
- Packages: `.npmrc`, `.yarnrc*`, `.yarn/releases/`, `.yarn/plugins/`, `.pnpmrc`, pnpm files, `bunfig.toml`, and `package.json` when its scripts, hook settings or package manager change. A version or dependency change alone is ordinary.
- `.envrc`, which direnv runs.

The exact list is `src/core/protected-paths.constants.ts`. Makefiles are not on it: they are ordinary source and run only when someone runs them. Add them yourself if you want the question.

`clawAI.protectedPaths` in your user settings (an array, default empty) adds more. `infra` matches that name at any depth; `deploy/prod` matches from the workspace folder.

## How it works

- `protectedCallTargets` (`src/core/protected-paths-call.ts`) lists the protected files a call would write. It covers create, update, patch, delete, copy, rename at either end, notebooks, exports, saved workflows, git restore and commands.
- Names are compared after folding case, look-alike and invisible characters, both slashes, `..`, trailing dots and spaces, and `file:stream` suffixes. A Windows short name such as `VSCODE~1` always asks as a path.
- Links are followed on disk (`src/infrastructure/protected-path-landing.ts`), including a link whose target does not exist yet.
- `evaluatePolicyV2` answers `PROTECTED_PATH_APPROVAL_REQUIRED` after every deny and before rules, trust and mode.
- The check runs again just before the call. A link moved in between, or a second use of one approval, is refused.
- The older edit flow asks through `protectedFinalDiff`, which is never remembered.
- SDK: `src/sdk/protected-write-check.ts`. A caller's approver gets `protectedPaths` on the request.

## How it fails

- When the new `package.json` cannot be worked out, it asks.
- An unreadable entry in the setting is ignored; the other entries and the built-in list still count.
- In a remote or virtual workspace links cannot be followed. The spelling is still judged.

## Security

- The list is code. A repository, a project policy or an organization cannot shorten it. The setting is read from user settings only and can only add.
- "Always allow", allow rules, trusted commands and the automatic reviewer do not skip the question. A deny rule still wins.

## What it cannot see

- A program that chooses its own target: a build script, an installer, `node tool.js`. Approving a command approves what it does.
- Shell tricks that build a name at run time: wildcards, variables, joined strings, encoded text.
- What `git switch`, `pull`, `merge` or `restore .` bring in, and what an MCP server writes.
- A tool that rewrites `package.json` by its own rules, such as a formatter.
- Links named in a command of more than 2,000 different words.
- In the edit flow, your own additions are matched by spelling, not through links.
- There is no command-line flag for additions; SDK callers pass `protectedPaths`.

The command sandbox is the protection for these.

## Tests

`tests/unit/protected-paths.test.ts`, `protected-paths-call.test.ts`, `runtime-policy-v2-adapter.protected.test.ts`, `sdk-protected-writes.test.ts` and `protected-final-diff.test.ts`.

## Not verified

- The unit tests `protected-paths.test.ts` and `protected-paths-call.test.ts` passed on 2026-12-24. No type check or lint was run for this page.
- No live round in a real editor, and no check on macOS or Linux.

## Review when

- `src/core/protected-paths.constants.ts` changes.
- A new place where the agent can write is added.

Last verified: 2026-12-24 against version 1.148.0.
