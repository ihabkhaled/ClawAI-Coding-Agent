# eslint

<!-- akinator:generated:begin -->
<!-- Facts extracted from the manifests and the source tree. This block
     is rewritten on every run; write outside it. -->

- **Ecosystem:** npm
- **Version:** `^9.39.4`
- **Kind:** dev
- **Declared in:** `package.json`
- **Used in:** 0 files - no import found. It may be a CLI, a type package, a plugin loaded by configuration, or unused.
- **Decisions and incidents:** none recorded
- Regenerate with: `python skills/akinator/scripts/extract_libraries.py --write`

<!-- akinator:generated:end -->

## Why this library

The single lint gate (`npm run lint`).

## How we use it

Flat config in `eslint.config.mjs`: `complexity` 12, `max-lines` 500, `no-console`, `import/no-cycle`, `import/order`, `vscode` forbidden in core, sdk and headless, no value import of views or webview from the lower layers (`context/module-map.md`).

## Pitfalls and incidents

Nothing recorded beyond the typescript-eslint upgrade finding.

## Upgrade and security notes

Dev dependency `^9.39.4`. After a bump run `npm run lint`.

Review when: the dependency is bumped, removed or its imports move.
Last verified: 2026-12-24 against version 1.148.0.
