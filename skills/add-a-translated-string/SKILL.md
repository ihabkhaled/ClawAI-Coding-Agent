---
name: add-a-translated-string
description: Add a user-facing string (runtime or package.nls) with real translations in all 12 locales. Use for any new text shown to users.
---

# Add a translated string

Locales: ar de es fa fr hi it ja pt ru th zh (English is the source).

## When to use

Any new user-facing text: a runtime `vscode.l10n.t` string or a `package.nls.json` key.

## When NOT to use

The text is never shown to users (logs, tests, code identifiers).

## Procedure

1. **Source string.** Runtime: `vscode.l10n.t('Text {0}', arg)` in `src/`;
   `scripts/generate-locales.mjs` scans `src/` for these calls (the log line reports how many
   runtime messages it found). Manifest text: add `"key": "English"` to `package.nls.json`.
2. **Translations.** Add `scripts/<feature>-translations.mjs` exporting
   `<feature>Translations = { ar: {'English': '...'}, ... }` for all 12 locales
   (copy the shape of `scripts/permission-mode-translations.mjs`). Real
   translations only: no English copies; keep `{0}` placeholders.
3. **Wire.** Import it in `scripts/generate-locales.mjs` and add
   `<feature>Translations[locale][message] ??` to the chain in `translate()`.
   An unwired entry silently falls back to English.
4. **Generate.** `npm run l10n:build` rewrites `l10n/bundle.l10n*.json` and
   `package.nls.*.json`. Stage them.
5. **Baseline.** `l10n/untranslated-baseline.json` lists legacy strings still equal
   to English. Do not add new strings to it.
   `tests/unit/localization-coverage.test.ts` fails on new untranslated strings, on
   baseline entries that are now translated, and on entries for removed messages. The baseline
   may only shrink (`docs/RULES.md` rule 11). A string that is the same in every locale (a brand
   name) is a plain constant, not a `vscode.l10n.t` call (`docs/TESTING.md`, gotchas).

## Commands

```bash
npm run l10n:build && npm run l10n:verify
npx vitest run tests/unit/localization-coverage.test.ts
```

## Pitfalls

- `l10n:verify` = regenerate + `git diff --exit-code`: unstaged generator output fails it.
- The translation key IS the English text; any edit to the English string orphans its translations.
- Webview text must arrive through the message channel, not be hardcoded in `media/`.

## Definition of done

Real translations exist for all 12 locales, the generator is wired, `l10n:build` output is staged, and `l10n:verify` and the localization test pass.

## Review when

- `scripts/generate-locales.mjs` changes its `translate()` chain or its locale list, or
  `tests/unit/localization-coverage.test.ts` changes what the baseline allows.

Last verified: 2026-12-24 against version 1.148.0.
