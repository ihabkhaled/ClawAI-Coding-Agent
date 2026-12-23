# 0019. Approvals show the real effect, protected files always ask, and git is asked about its own configuration

Status: accepted, 2026-12-05 (1.140.0); extended 2026-12-23 (1.147.0).

Rules 21 and 22 in [`docs/RULES.md`](../RULES.md) hold it.

## Why

- **Business:** a page or a repository can hide instructions for the agent. One silent write to an editor task, a git hook
  or a CI file turns them into code on a developer machine or in a company pipeline ([protected files](../wiki/features/protected-paths.md)).
- **Product:** a person approves what will run, not a name for it. The 1.139.0 cards of `workspace.process` and MCP hid the
  program, arguments or environment. People who choose Autonomous Scoped to stop routine questions still get this one.
- **Technical:** a mode, a trust list or an earlier yes answers "may it edit files"; it cannot answer "may it change the
  rules". A hand-written git config parser disagreed with git in four ways ([change record](../changes/2026-12-05-security-and-opt-in-tools.md)).

## Decisions

1. **A card shows the program path, folder, every argument, environment variables with their values and typed data, or
   the call is refused.** Since 1.147.0 every tool's card shows the real effect (command, request, database statement,
   commit, typed text) with hidden characters made visible and secrets hidden; text too long opens in full, and a call
   that cannot be shown honestly is not run. An approval of configuration read from a file is bound to a fingerprint of it.
2. **Files that can run code later or change the agent's own limits ask in every mode**, including Autonomous Scoped and
   reviewed auto mode: editor tasks, git hooks, CI files, package scripts, ClawAI's own settings and the ignore files. An
   SDK run with no approver refuses. The user can add files; a repository cannot shorten the list.
3. **Plan mode is decided before any "ask".**
4. **Do not parse another program's configuration to decide it is safe; ask that program** (`git config --list --includes
--show-scope`) and refuse when it cannot answer. Alternative rejected: extending the git parser.
5. **Requests to skip a repository's git hooks are refused**, and failed commits, pushes and merges say why (1.147.0).

## Consequences

- Untrusted workspaces with program keys in git config lose git; git 2.26 or newer is needed; relative process paths are refused.
- Rule 21 once said the shell card was not covered; since 1.147.0 every tool's card, the shell script included, follows it (`tests/unit/approval-card.test.ts`).
- Tests: `tests/unit/runtime-policy-v2-adapter.process.test.ts`, `tests/unit/mcp-approval-binding.test.ts`,
  `tests/unit/git-hardening-config.test.ts`, `tests/unit/protected-paths.test.ts`, `tests/unit/sdk-protected-writes.test.ts`.
