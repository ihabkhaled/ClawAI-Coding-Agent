# typescript-eslint

<!-- akinator:generated:begin -->
<!-- Facts extracted from the manifests and the source tree. This block
     is rewritten on every run; write outside it. -->

- **Ecosystem:** npm
- **Version:** `^8.74.0`
- **Kind:** dev
- **Declared in:** `package.json`
- **Used in:** 2 files
  - `eslint.config.mjs`
  - `tests/unit/code-gates.helpers.ts`
- **Decisions and incidents:** none recorded
- Regenerate with: `python skills/akinator/scripts/extract_libraries.py --write`

<!-- akinator:generated:end -->

## Why this library

Type-aware lint rules on the TypeScript sources.

## How we use it

`eslint.config.mjs` uses `strictTypeChecked` plus `stylisticTypeChecked`, run with `--max-warnings=0`.

## Pitfalls and incidents

The 2026-11-28 upgrade (1.116.0) found 38 real issues, fixed with no behaviour change: zod `error` for `message`, DNS `order: 'verbatim'`, real `vscode.Disposable` objects, a real `ViewColumn`, and Playwright waits that actually wait.

## Upgrade and security notes

Dev dependency `^8.74.0`. After a bump run `npm run lint`; new rules can add findings that must be fixed in the code, not silenced.

Review when: the dependency is bumped, removed or its imports move.
Last verified: 2026-12-24 against version 1.148.0.
