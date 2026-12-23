# prettier

<!-- akinator:generated:begin -->
<!-- Facts extracted from the manifests and the source tree. This block
     is rewritten on every run; write outside it. -->

- **Ecosystem:** npm
- **Version:** `^3.9.6`
- **Kind:** dev
- **Declared in:** `package.json`
- **Used in:** 3 files
  - `scripts/generate-supply-chain.mjs`
  - `scripts/generate-surface-inventory.mjs`
  - `tests/unit/tools-doc.test.ts`
- **Decisions and incidents:** none recorded
- Regenerate with: `python skills/akinator/scripts/extract_libraries.py --write`

<!-- akinator:generated:end -->

## Why this library

One formatting style for code and docs.

## How we use it

`npm run format:check` is part of `npm run check`. `.prettierrc.json`: single quotes, trailing commas, width 100, LF. Documentation files are formatted too.

## Pitfalls and incidents

Running `npm run format` over a whole folder reformats other people's files; format only the files you changed with `npx prettier --write <files>`.

## Upgrade and security notes

Dev dependency `^3.9.6`. After a bump run `npm run format:check`; a new version can reformat files.

Review when: the dependency is bumped, removed or its imports move.
Last verified: 2026-12-24 against version 1.148.0.
