# 2026-12-05: wiring pass over the feature-backlog wave B files

- **Who and when:** requested by the owner; built by a Claude agent; 2026-12-05; release target 1.140.0 (version not
  bumped in this record).
- **What:** wave B of [`docs/plans/2026-12-05-feature-backlog.md`](../plans/2026-12-05-feature-backlog.md) shipped 12
  features as new files only, with no two agents able to see each other's work. This pass makes the tree
  typecheck-, lint- and test-green again, wires the two items that were safe to wire without a design decision
  (code actions/CodeLens, item 17), fixes the webview-layer money-free violation in goal mode (F108), fixes a plan
  comment adapter's two type errors, adds real translations for every new runtime string, and records everything
  else as still unwired, with why.
- **Business why:** a change that leaves the tree red (failing typecheck, failing tests, untranslated strings)
  cannot land; "done" means gated, not merely built.
- **Product why:** "Explain", "Generate tests" and "Document" as CodeLens (off by default,
  `clawAI.codeLensEnabled`) is the one wave-B acceptance criterion this pass could deliver as a real, working
  surface without inventing a design decision for another feature.
- **Technical why:** `src/extension.ts` and the two composition roots behind most of wave B's remaining features
  (`src/services/agent-coordinator.ts`, `src/services/vscode-runtime-studio.ts`, `src/webview/chat-view-provider.ts`)
  were already at or within a handful of lines of the repository's 500-line ceiling before this pass started. That
  is not an accident: wave B's own doc comments (`agents-overview-items.ts`, `fix-with-clawai-command.types.ts`,
  `merge-conflict-service.ts`'s `MergeConflictResolverPort`, `review-my-changes-service.types.ts`'s
  `ReviewFixRunPort`) already say a later wave does the deep wiring. This pass took the one extraction the ceiling
  allowed (`registerCoreCommands` out of `extension.ts`, into `src/services/register-core-commands.ts`) and used the
  room it freed for the two safe registrations, rather than guessing at the composition-root refactor the remaining
  items need.

## What is wired now

- **Item 17 (code action and CodeLens entry points):** `registerCodeActions()` and `registerCodeLens()` are called
  from `activate()`. CodeLens is off by default via the new `clawAI.codeLensEnabled` setting (`RuntimeConfiguration`
  in `src/services/configuration-service.ts`); both providers only ever dispatch to the already-contributed
  `clawAI.askSelection` / `clawAI.generateTests` / `clawAI.generateDocs` commands, so no new command id was needed.
- **Item 12 (goal mode), F108 fix only:** `src/webview/goal-mode-markup.ts` and `.types.ts` no longer carry
  `spendMicroUsd` / `maxSpendMicroUsd` — the webview layer may never compute or format a money amount
  (`tests/unit/run-cost-disclosure.test.ts`). `src/services/goal-mode-wording.ts` is the new host-side formatter
  (`toGoalModeStatusPayload`) that turns a `GoalModeStatus` into the display-ready `spendDisplay` /
  `spendLimitDisplay` strings the panel is allowed to render. Nothing yet calls it: posting a live status update
  during a run, and opening the form from a real panel instance, are unwired (see below).
- **Item 6 (plan comments), bug fix only:** `src/infrastructure/plan-document-adapter.ts`'s two typecheck errors are
  fixed (an excess-property check on the returned handle, and an unguarded `thread.range`). The comment-reply
  command wiring itself remains unwired per that file's own doc comment ("out of scope for this change").
- **Translations:** every `vscode.l10n.t()` / `%key%` string wave B's files added — 61 runtime messages plus the new
  `config.codeLensEnabled` setting description — now has a real, idiomatic translation in all 12 locales
  (`scripts/feature-backlog-translations.mjs`, wired into `scripts/generate-locales.mjs`'s `translate()` chain).
  `{0} tokens` (es/pt) and `Screenshot` (de/it) are genuinely identical to the English source in those locales
  (a common loanword), so they were added to `l10n/untranslated-baseline.json` rather than forced into a
  non-idiomatic rendering.
- **Test/doc counts:** `tests/unit/surface-inventory.test.ts`'s row count (174 → 175, the new setting) and
  `npm run inventory:surface` / `docs/parity/SURFACE_INVENTORY.md` are current.
  `scripts/package-audit.mjs`'s Connect-command check was reading only `src/extension.ts`; it now reads the same
  combined `registrationSource` the rest of the audit already builds, so moving a command array to a new
  `register-*` file does not make this check only, and no other, assertion silently stop being enforced.

## What is still unwired, and why

- **Item 3 (Fix with ClawAI):** `FixWithClawAiCodeActionsProvider` and `fixWithClawAi()` both depend on an
  `openRun(request: FixRunRequest)` that opens a real run against an explicit path, range and pre-filled message.
  Today's `AgentCoordinator.ask` / `runEditWorkflow` only take a `ContextMode` ('file' | 'selection' | 'workspace')
  that reads the _active editor's_ context and an interactively-typed prompt (`promptWorkflowRequest` /
  `promptQuestion`, both `vscode.window.showInputBox` with no way to pass a default). There is no existing path from
  a diagnostic or failed test to a run that does not require the user to retype the issue by hand, which would
  defeat the feature's own point. This applies to both the diagnostic quick-fix and the failed-test entry point
  (the task's own brief flags the latter as explicitly undecided; the former has the identical gap). Building one
  is a design decision, not mechanical wiring — left unwired.
- **Item 11 (agents overview):** `agents-overview-items.ts`'s own doc comment says the real adapter from chats,
  sub-agents, processes and schedules, plus the Stop/Open/Approve commands, is "a later wave"; `AgentOverviewInput`
  has four independent sources with no existing combined adapter. Registering the view now would mean either
  guessing at that adapter under time pressure or shipping a view that always reports "Nothing is running" even
  when work is in flight — worse than not shipping it. Left unwired.
- **Item 8 (merge conflict resolution):** `MergeConflictService`'s own `MergeConflictResolverPort` doc comment says
  which model, cost class and approval surface proposes a resolution is "a wiring decision for a later wave,"
  not something this service should guess at. Without a real resolver, the service cannot be constructed
  meaningfully. Left unwired.
- **Item 7 (review my changes):** the real `ReviewDiffPort` and `ReviewAgentRunnerPort` implementations exist, but
  only as private state inside `VscodeRuntimeStudio` (`git`) and a constructor-local variable (`subAgents`) that
  back the model-facing `runtime.review` tool — neither is exposed for reuse by a user-facing command, and
  `VscodeRuntimeStudio` / `AgentCoordinator` have at most a handful of lines of headroom before the 500-line
  ceiling. Exposing them safely is a composition-root change, not a one-line registration. `ReviewFixRunPort` is
  explicitly documented as "a stub until item 3 exists," and item 3 is unwired this pass too. Left unwired.
- **Item 4 (context meter), item 16 (Mermaid/math), item 14 (project memory), item 15 (browser evidence),
  item 13 (more hook events):** each has a pure, tested `src/core` / `src/webview` module, but none has a caller
  yet. `src/webview/chat-markup.ts` (the webview's render composition) and `src/webview/chat-view-provider.ts`
  (497 of 500 lines) are the places Mermaid/math rendering and the context meter would have to be spliced in;
  the latter has effectively no room left. Wiring these needs the same composition-root headroom work as items 7,
  8 and 11, which is out of scope for a same-day pass that must not guess at a 500-line-ceiling refactor. Left
  unwired.

## Verification

- `npm run typecheck`: clean.
- `npm run lint`: clean (`--max-warnings=0`).
- `npm run test:unit -- --maxWorkers=6`: 714 files, 9230 passed, 5 skipped, 0 failed.
- `npm run test:integration`: 14 passed, 1 skipped (123 tests, 120 passed, 3 skipped).
- `npm run build`: all four bundles built.
- `npm run security:check`: npm audit, gitleaks, code-scanning, Dependabot and secret-scanning alerts all clean.
- `npm run package:audit`: OK — 70 commands, 13 locales, strict CSP, no secret settings.
- `npm run inventory:verify`: OK — 175 rows match the manifest.
- `python -I skills/akinator/scripts/akinator_coverage.py . --strict`: 0 critical/medium/low; 29 high `doc-truth`
  findings, all pre-existing and about paths that live in the parent monorepo (`apps/claw-frontend/...`,
  `docs/01-executive-context/...`), not reachable from inside this sub-repo checkout — none introduced by this
  pass, none touch a file this pass changed.
- `python -I skills/akinator/scripts/akinator_trace.py check`: OK, 275 changed paths accounted for.
- `npm run l10n:verify`: **fails**, as expected — it is `generate-locales.mjs` plus `git diff --exit-code`, and
  nothing in this pass is committed yet. Red until the commit that lands this change.
- **Not verified:** real editor/extension-host/Playwright lanes, live backend, GitHub CI, macOS/Linux. Translations
  were written directly by the agent, not reviewed by native speakers.
- **Next (future, not done):** the composition-root extraction that would give `agent-coordinator.ts`,
  `vscode-runtime-studio.ts` and `chat-view-provider.ts` room to wire items 3, 4, 7, 8, 11, 13, 14, 15 and 16; the
  design decision for Fix with ClawAI's run-opening path; the agents-overview live adapter.

## Paths covered

- `docs/adr/README.md`
- `l10n/bundle.l10n.ar.json`
- `l10n/bundle.l10n.de.json`
- `l10n/bundle.l10n.es.json`
- `l10n/bundle.l10n.fa.json`
- `l10n/bundle.l10n.fr.json`
- `l10n/bundle.l10n.hi.json`
- `l10n/bundle.l10n.it.json`
- `l10n/bundle.l10n.ja.json`
- `l10n/bundle.l10n.json`
- `l10n/bundle.l10n.pt.json`
- `l10n/bundle.l10n.ru.json`
- `l10n/bundle.l10n.th.json`
- `l10n/bundle.l10n.zh.json`
- `l10n/untranslated-baseline.json`
- `package.json`
- `package.nls.ar.json`
- `package.nls.de.json`
- `package.nls.es.json`
- `package.nls.fa.json`
- `package.nls.fr.json`
- `package.nls.hi.json`
- `package.nls.it.json`
- `package.nls.ja.json`
- `package.nls.json`
- `package.nls.pt.json`
- `package.nls.ru.json`
- `package.nls.th.json`
- `package.nls.zh.json`
- `scripts/feature-backlog-translations.mjs`
- `scripts/generate-locales.mjs`
- `scripts/package-audit.mjs`
- `src/extension.ts`
- `src/infrastructure/plan-document-adapter.ts`
- `src/services/configuration-service.ts`
- `src/services/goal-mode-wording.ts`
- `src/services/register-core-commands.ts`
- `src/webview/goal-mode-markup.ts`
- `src/webview/goal-mode-markup.types.ts`
- `docs/parity/SURFACE_INVENTORY.md`
- `tests/helpers/runtime-configuration.ts`
- `tests/unit/agent-connection-service.session-boundaries.test.ts`
- `tests/unit/agent-coordinator-prompts.test.ts`
- `tests/unit/agent-execution-presenter.test.ts`
- `tests/unit/agent-run-commit-cancellation.test.ts`
- `tests/unit/agent-run-conversation.test.ts`
- `tests/unit/agent-run-diagnostics.test.ts`
- `tests/unit/agent-run-repair.test.ts`
- `tests/unit/agent-run-service.request-boundaries.test.ts`
- `tests/unit/agent-run-service.test.ts`
- `tests/unit/surface-inventory.test.ts`
- `tests/unit/workspace-context-service.file-ranges.test.ts`
- `tests/unit/workspace-context-service.test.ts`
- `tests/unit/workspace-context-speed.test.ts`
