# ClawAI Coding Agent - Codex notes

> **AKINATOR ON EVERY COMMIT. NO COMMAND, NO EXCEPTION.** The full pass runs on every change:
> docs, ADR, rules, skills, context and memory land in the **same commit** as the code, and the
> final report lists that knowledge delta by path. A code commit without it is not done.
> Rule 17 in [docs/RULES.md](docs/RULES.md); runbook [skills/akinator/SKILL.md](skills/akinator/SKILL.md).

> **Every new chat or window opens with the progress board, bars and percentages, unasked ([rule 31](docs/RULES.md)).**

Start at [`AGENTS.md`](AGENTS.md): it is the router for every agent. This file adds only
what is specific to Codex.

- **Akinator runs on every change, with no command** (`docs/RULES.md` rule 17). Read
  [`skills/akinator/SKILL.md`](skills/akinator/SKILL.md); `$akinator` is only the explicit
  fallback. Where each station lands: [`context/akinator-station-map.md`](context/akinator-station-map.md).
- Engineering policy, layers and the never-list: [`CLAUDE.md`](CLAUDE.md) applies to every agent.
- The living wiki is `docs/wiki/`; the GitHub wiki is its mirror.
- How to bump Node here: [`skills/bump-node`](skills/bump-node/SKILL.md) (`.nvmrc` is the one place).
- Main is reached only through `npm run ship`; never push by hand, never bypass a hook.

## Core knowledge (identical in every router)

Context maps:

- `context/akinator-station-map.md`
- `context/stack.md`

Rules, contracts and reference:

- `docs/API_CONTRACTS.md`
- `docs/ARCHITECTURE.md`
- `docs/CI_FAILURES.md`
- `docs/FAQ-AGENT-TOOLS.md`
- `docs/HEADLESS.md`
- `docs/PERMISSION_MATRIX.md`
- `docs/PRODUCT.md`
- `docs/ROADMAP.md`
- `docs/RULES.md`
- `docs/SECURITY.md`
- `docs/TESTING.md`
- `docs/TOOLS.md`

Homes of what the project knows:

- `docs/wiki/index.md` (the living wiki, every category)
- `docs/guide/README.md` (the user guide)
- `docs/wiki/architecture/README.md` and `context/module-map.md` (how the code is laid out, folder by folder)
- `docs/wiki/features/commands-reference.md` and `settings-reference.md` beside it (every command and setting)
- `docs/adr/README.md` (decisions)
- `docs/parity/PROGRAM.md` (the parity program; audits and remainders beside it)
- `docs/plans/2026-12-05-feature-backlog.md` (plans and proposals live in `docs/plans/`)
- `docs/changes/2026-12-23-bulk-feature-release.md` (change records live in `docs/changes/`)
- `memory/README.md` (dated lessons)

Skills (every runbook in `skills/`):

- `skills/add-a-backend-client-with-fallback/SKILL.md`
- `skills/add-a-chat-panel-extra-or-page/SKILL.md`
- `skills/add-a-command-or-view/SKILL.md`
- `skills/add-a-runtime-tool/SKILL.md`
- `skills/add-a-translated-string/SKILL.md`
- `skills/akinator/SKILL.md`
- `skills/bump-node/SKILL.md`
- `skills/deliver-a-flagship-with-the-agent/SKILL.md`
- `skills/handle-a-secret-alert/SKILL.md`
- `skills/land-a-release/SKILL.md`
- `skills/orchestrate-parallel-agents/SKILL.md`
- `skills/show-the-progress-board/SKILL.md` (every progress answer, rule 31)
- `skills/run-live-rounds/SKILL.md`
- `skills/run-long-commands-with-process-watch/SKILL.md`
- `skills/run-the-editor-lanes/SKILL.md`
- `skills/secure-every-change/SKILL.md`
- `skills/setup-a-fresh-worktree/SKILL.md`
- `skills/ship-to-main-safely/SKILL.md`
- `skills/test-a-ui-with-the-browser-tool/SKILL.md`
- `skills/test-an-api-with-http-request/SKILL.md`
- `skills/verify-coding-agent-readiness/SKILL.md`
- `skills/version-every-change/SKILL.md`
- `skills/write-a-plan-file/SKILL.md`

The changelog is `CHANGELOG.md`; the product, install and first use are in `README.md`.

The full runbook list is in `skills/` and `AGENTS.md`.
