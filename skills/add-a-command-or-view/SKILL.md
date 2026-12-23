---
name: add-a-command-or-view
description: Contribute a new VS Code command, view, or setting in the ClawAI Coding Agent. Use when package.json contributes changes.
---

# Add a command, view or setting

## When to use

`package.json` `contributes` changes: a new command, view, menu, keybinding or setting.

## When NOT to use

The change adds only runtime logic with no manifest entry (see `add-a-runtime-tool`), or only a string (see `add-a-translated-string`).

## Procedure

1. **Manifest.** `package.json` `contributes.commands` (id `clawAI.<name>`,
   `title: "%command.<name>%"`, `category: "ClawAI"`), plus `menus`,
   `keybindings`, `views` or `configuration` as needed.
2. **NLS.** Add every `%key%` to `package.nls.json`, then follow
   `skills/add-a-translated-string` so the 12 `package.nls.<locale>.json` are real.
3. **Register.** Call `vscode.commands.registerCommand('clawAI.<name>', ...)` in a
   `src/services/register-*.ts` file (or view provider). `package:audit` counts a
   command only if its id appears in a file that calls `registerCommand`. Logic lives
   in a service, not the registration file.
4. **Settings.** Core settings are read through `src/services/configuration-service.ts`; a
   feature's own setting is read with `userSetting('<suffix>', schema, fallback)` from
   `src/services/feature-settings.ts`, which takes the user's own value only, so a cloned
   repository's `<workspace>/.vscode/settings.json` cannot switch a feature on (`docs/RULES.md` rule 20).
   Do not call `vscode.workspace.getConfiguration` in new code outside those two files. No
   secret-bearing settings (`package:audit` refuses them).
   `tests/unit/contributed-settings.test.ts` checks every contributed setting has a default of
   its declared type and is read somewhere under `src/`.
5. **Counts.** Bump `commands.length` in `tests/unit/contributed-commands.test.ts`,
   run `npm run inventory:surface`, and bump `rows.length` in
   `tests/unit/surface-inventory.test.ts` to match.
6. **Tests.** Handler success and failure; trust/permission checks if it touches the workspace.
7. **Docs.** README/CHANGELOG only after the call path exists.

## Commands

```bash
npm run l10n:build
npm run inventory:surface
npx vitest run tests/unit/contributed-commands.test.ts tests/unit/contributed-settings.test.ts tests/unit/surface-inventory.test.ts
npm run package:audit
```

## Pitfalls

- `inventory:verify` fails if a manifest entry has no row; regenerate, do not hand-edit.
- A command that moves a view needs real-editor proof: `vscode.moveViews` ignores an unknown destination without an
  error. `npm run package`, then `npx playwright test --config playwright.vscode.config.ts side-bar-placement`; set
  `CLAW_VSCODE_PATH` to the `Code.exe` of a downloaded floor build to run it on the floor.
- The real-editor and extension-host lanes refuse to start on a desktop (`scripts/desktop-window-guard.mjs`, `docs/RULES.md` rule 19: only
  Linux or `CI=true` pass, because a new window takes focus). Run them in CI or in a Linux container with
  `npm run test:host:container` and `npm run test:vscode:container`. `CLAW_ALLOW_DESKTOP_WINDOWS=1` is for a person
  at the machine; an agent never sets it.
- Existing rows keep Status/Evidence; new rows start NOT RUN. Record real evidence only.
- `l10n:verify` diffs against git: stage the regenerated files.
- `tests/unit/contributed-commands.test.ts` also refuses a setting name that sits inside another setting's name
  (`clawAI.a.maxPerDay` next to `clawAI.a`), which VS Code cannot store (`docs/CI_FAILURES.md` row 24).

## Definition of done

Manifest, NLS keys, registration, count tests and `inventory:surface` all agree, and `package:audit` plus the three named unit tests pass.

## Review when

- `contributes` in `package.json` gains a new kind of entry, or the count tests, `scripts/package-audit.mjs`
  or `scripts/generate-surface-inventory.mjs` change how they find a registration.

Last verified: 2026-12-24 against version 1.148.0.
