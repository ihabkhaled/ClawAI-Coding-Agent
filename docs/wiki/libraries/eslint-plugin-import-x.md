# eslint-plugin-import-x

<!-- akinator:generated:begin -->
<!-- Facts extracted from the manifests and the source tree. This block
     is rewritten on every run; write outside it. -->

- **Ecosystem:** npm
- **Version:** `^4.18.1`
- **Kind:** dev
- **Declared in:** `package.json`
- **Used in:** 1 file
  - `eslint.config.mjs`
- **Decisions and incidents:** none recorded
- Regenerate with: `python skills/akinator/scripts/extract_libraries.py --write`

<!-- akinator:generated:end -->

## Why this library

Import order and import cycles.

## How we use it

Registered under the alias `import`: `import/order` (alphabetical, blank line between groups) and `import/no-cycle`.

## Pitfalls and incidents

Import order follows the 4.18 behaviour.

## Upgrade and security notes

Dev dependency `^4.18.1`. After a bump run `npm run lint` over the whole tree.

Review when: the dependency is bumped, removed or its imports move.
Last verified: 2026-12-24 against version 1.148.0.
