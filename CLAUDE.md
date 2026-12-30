# ClawAI Coding Agent - canonical engineering policy

> **AKINATOR ON EVERY COMMIT. NO COMMAND, NO EXCEPTION.** The full pass runs on every change:
> docs, ADR, rules, skills, context and memory land in the **same commit** as the code, and the
> final report lists that knowledge delta by path. A code commit without it is not done.
> Rule 17 in [docs/RULES.md](docs/RULES.md); runbook [skills/akinator/SKILL.md](skills/akinator/SKILL.md).

> **Every new chat or window opens with the progress board, bars and percentages, unasked ([rule 31](docs/RULES.md)).**

Thin, security-sensitive VS Code client of the ClawAI platform. The backend owns
auth, sessions, entitlements, quota, routing, provider keys, inference, audit.
The extension owns editor UX, bounded context, rendering and safe edit
application. Must build and release alone: never import the parent monorepo.

Router: `AGENTS.md` (gates, blockers) - `docs/RULES.md` (enforced rules) -
`skills/` (runbooks) - `docs/ARCHITECTURE.md`, `API_CONTRACTS.md`, `TESTING.md`,
`SECURITY.md`, `PUBLISHING.md`, `adr/`, `parity/` (audit + surface inventory).
The agent's tools: `docs/TOOLS.md` (generated: `npm run docs:tools`), `docs/HEADLESS.md`, `docs/FAQ-AGENT-TOOLS.md`.

## Akinator runs on every change (no command)

`docs/RULES.md` rule 17: every change runs the full Akinator pass from
`skills/akinator/SKILL.md` (where each station lands: `context/akinator-station-map.md`).
Start with `python -I skills/akinator/scripts/akinator_context.py pack --for "<task>"`,
declare the knowledge delta by path, and land docs, the wiki (`docs/wiki/`), skills,
rules, `context/` and `memory/` in the same commit as the code. Rule 18: record the
business, product and technical why, before and after, date, requester and the tests
actually run. The GitHub wiki is a mirror of `docs/wiki/`; never edit it by hand.

## Layers (imports point down only; `import/no-cycle` is on)

- `src/extension.ts` composes everything.
- `src/views/`, `src/webview/` (+ `media/`): UI. Webview: strict CSP, nonce, text-only untrusted rendering, validated messages.
- `src/services/`: application services, `register-*` command wiring, `ConfigurationService`.
- `src/infrastructure/`: VS Code adapters (the only place `vscode` API is wrapped).
- `src/backend/`: the only HTTP boundary (zod-validated responses).
- `src/core/`: pure logic, no `vscode`, no I/O ports leaked.
- `src/headless/`, `src/sdk/`: CLI and SDK entry points.

## Never

- Open a window on the owner's desktop, minimized or not (`docs/RULES.md` 19): editor lanes run in CI or Linux under xvfb; never set `CLAW_ALLOW_DESKTOP_WINDOWS`.
- `any`, `!`, `console.*`, `eslint-disable`, `@ts-ignore`; `import type` for types.
- Files over 500 lines (blank/comments skipped); complexity over 12; `--max-warnings=0`.
- Inline type/interface/const in logic files: put them in `*.types.ts` / `*.constants.ts`.
- Code without tests (success and failure paths); a claim for a module nothing imports.
- User text outside `vscode.l10n.t` / `package.nls`; English-only or fake translations (12 locales).
- Logging or storing tokens, passwords, prompts, unredacted backend errors (use `src/core/redaction.ts`).
- Read settings any way but `ConfigurationService`; add a secret-bearing setting.
- `innerHTML` for model/backend data; unvalidated backend or webview input.
- `--no-verify`, gate bypass, VSIX at repo root (goes in `builds/`).
- `git push` to main by hand: use `npm run ship` (Linux gate, release gates, secret scan, then watch GitHub CI + Release until green). A red gate is fixed before any other work. `docs/CI_FAILURES.md`.

## Gates

`npm run check` is the local aggregate of `check:quality`,
`check:unit`, and build. GitHub splits version, quality, unit/coverage,
extension-host, Playwright, and dependency audit into independent jobs so they
can run in parallel. The Package VSIX job depends on all of them and runs last.
Before every push use `npm run preflight` or `npm run ship`.
Nobody waits idle for a release; one agent watches it (`docs/RULES.md` 38).

## Known traps

- The Node version is written only in `.nvmrc`; to bump Node here, `skills/bump-node`.
- A new kind of answer syntax must pass two gates, `DRAWABLE_ANSWER_PATTERN` (`media/chat.js`) and `MARKDOWN_PATTERN` (`src/core/answer-markdown.constants.ts`), or it is never drawn.
- `src/core/text-direction*` is a copy of the web app's direction rules; change both sides and keep the same test sentences.
- `coverage:scope` reads git-TRACKED files: `git add` a new file before running it.
- A new file under `src/core/runtime/` must also be listed in `vitest.config.ts` coverage `include`, or `coverage:scope` fails the Linux gate (1.121.0, 2026-11-28).
- `l10n:verify` diffs against git: regenerate (`l10n:build`) and stage, else it fails.
- `package:audit` counts a command only if its id is in a file calling `registerCommand`.
- Adding a command/view/setting/tool bumps count tests (`tests/unit/contributed-commands.test.ts`, `tests/unit/surface-inventory.test.ts` row count) and needs `npm run inventory:surface`.
- Windows CRLF phantom diffs: `.gitattributes` is `eol=lf`; do not "fix" by mass rewrite.
- Git credential manager can hang on push: use the `gh` credential helper (`gh auth setup-git`).
- Fresh worktree: `skills/setup-a-fresh-worktree/SKILL.md` (`npm ci --ignore-scripts`).
- Changing a tool's definition, category or the permission code makes `tests/unit/tools-doc.test.ts` fail until `npm run docs:tools` is run and the result committed.

## Skills

`akinator` (always on), `setup-a-fresh-worktree`, `version-every-change`, `verify-coding-agent-readiness`,
`add-a-runtime-tool`, `add-a-command-or-view`, `add-a-translated-string`,
`land-a-release`, `ship-to-main-safely`, `add-a-backend-client-with-fallback`, `run-live-rounds`,
`deliver-a-flagship-with-the-agent`, `test-a-ui-with-the-browser-tool`, `test-an-api-with-http-request`,
`run-long-commands-with-process-watch`, `orchestrate-parallel-agents`, `write-a-plan-file`,
`handle-a-secret-alert`, `secure-every-change`, `bump-node`.
Every main-bound change is a release and advances the delivery minor version.
The repository pre-commit hook prepares the bump automatically and CI verifies
it. Release artifacts are generated after all CI gates pass, then the triggered
Release workflow creates the GitHub Release and publishes the exact final VSIX
to the VS Code Marketplace.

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
