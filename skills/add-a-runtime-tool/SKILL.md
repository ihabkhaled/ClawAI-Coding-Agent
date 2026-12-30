---
name: add-a-runtime-tool
description: Add or extend a runtime (agent) tool in the ClawAI Coding Agent. Use when the model needs a new tool or a new operation on an existing tool.
---

# Add a runtime tool

A tool is delivered only when the model can call it, policy classifies it, and a
test proves both (`docs/RULES.md` rule 1).

## When to use

The model needs a new agent tool or a new operation on an existing tool.

## When NOT to use

The change is a VS Code command or setting (see `add-a-command-or-view`), or a backend route only (see `add-a-backend-client-with-fallback`).

## Procedure

1. **Schema.** Add the operation's strict input schema in
   `src/core/runtime/runtime-tool-input-schemas.ts` using `strict({...}, [required])`. Every argument the executor reads
   must be listed there, or the registry refuses the call; and a result may hold no `undefined` value (leave the key
   out). Executor unit tests skip both checks, so also admit one invocation with the real definition.
   Bounded values only: no `pattern`, set `maxLength`/`maxItems`.
2. **Definition + executor.** Put the executor in `src/infrastructure/<name>-tool-executor.ts`
   (VS Code adapters) or `src/services/` (pure ports); export a `<name>ToolDefinition`.
   Types go in `*.types.ts`, constants in `*.constants.ts`.
3. **Register.** Add `{ definition, executor }` in
   `src/services/runtime-studio-registrations.ts` (see the `notifyUserToolDefinition` entry).
   Execution wiring lives in `src/services/vscode-runtime-execution.ts`.
4. **Policy class.** Add a row for every operation in the explicit table in
   `src/core/runtime/runtime-operation-classification.ts` (`READ`, `WRITE`, `RUN`,
   `MUTATE`, `NETWORK`, `PUBLISH`, `DESTROY`, `ELEVATE`: an `effect`, a risk `R0`-`R4` and
   `reversible`). `classify()` in `src/services/runtime-policy-v2-adapter.ts` only looks the
   row up. An operation with no row is treated as an asked, irreversible local mutation
   (`UNCLASSIFIED_OPERATION`), and `tests/unit/permission-matrix.test.ts` fails until you
   classify it. Anything that mutates local state is at least `local-mutation` / `R3`.
5. **Approval.** The adapter decides from the class and the permission mode, and asks the
   person through its `approve` callback; never bypass Workspace Trust, secret, path or
   command safety, and show the person what will run, not a name for it (`docs/RULES.md` rule 21).
6. **Redaction.** Results pass through `src/core/redaction.ts`; do not log arguments.
7. **Tests** in `tests/unit/`: executor success and failure, schema
   (`runtime-tool-input-schemas.test.ts`), catalog (`runtime-tool-catalog.test.ts`),
   `permission-matrix.test.ts`, and `runtime-executable-tools.test.ts` (every declared tool has an executor).
8. **Inventory + docs.** Regenerate what is generated: `npm run inventory:surface` (a new tool is a
   row, so bump `rows.length` in `tests/unit/surface-inventory.test.ts`), `npm run permissions:matrix`
   (`docs/PERMISSION_MATRIX.md`) and `npm run docs:tools` (`docs/TOOLS.md`); update
   `docs/API_CONTRACTS.md` only if a backend contract changed. Add a CHANGELOG line only once step 3
   is reachable.

## Commands

```bash
npx vitest run tests/unit/runtime-tool-catalog.test.ts tests/unit/runtime-executable-tools.test.ts tests/unit/permission-matrix.test.ts
npm run inventory:surface
npm run permissions:matrix
npm run docs:tools
git add <new files>   # coverage:scope reads tracked files
npm run coverage:scope
```

## Pitfalls

- An opt-in tool also needs its id in `src/core/external-text.constants.ts` when its output comes from
  outside, the registration in `src/services/runtime-studio-opt-in-tools.ts` and, optionally a one-line
  purpose for the approval card in `src/services/runtime-approval-card.ts` (translated, see below). `docs/PERMISSION_MATRIX.md` is computed from the
  registered definitions by `tests/unit/permission-matrix.test.ts`. It reads operations written as
  literals, constants or a spread of a table; a definition whose operations it cannot read makes the
  test throw instead of leaving the tool out (`ssh.read` and `workspace.contract` were once silently
  missing, 2026-12-05).

- A tool defined but not registered is scaffolding; the model sees a tool that fails.
- New user-facing strings need all locales (`skills/add-a-translated-string`).

## Definition of done

The model can call the tool, policy classifies it, and tests prove the executor, schema, catalog and classification (`docs/RULES.md` rule 1); `coverage:scope` passes.

## Review when

- `runtime-operation-classification.ts`, `runtime-studio-registrations.ts` or the policy adapter change how a
  tool is classified, registered or approved, or `scripts/generate-permission-matrix.mjs` or
  `scripts/generate-tools-doc.mjs` change.

Last verified: 2026-12-24 against version 1.148.0.
