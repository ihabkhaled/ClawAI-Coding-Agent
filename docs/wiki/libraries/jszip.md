# jszip

<!-- akinator:generated:begin -->
<!-- Facts extracted from the manifests and the source tree. This block
     is rewritten on every run; write outside it. -->

- **Ecosystem:** npm
- **Version:** `^3.10.1`
- **Kind:** runtime
- **Declared in:** `package.json`
- **Used in:** 6 files
  - `scripts/labs/verify-release-parity.mjs`
  - `src/infrastructure/deterministic-evidence-archive.ts`
  - `src/infrastructure/plugin-archive.ts`
  - `tests/unit/plugin-marketplace-service.test.ts`
  - `tests/unit/plugin-signature-install.test.ts`
  - `tests/unit/security-plugin-supply-chain.test.ts`
- **Decisions and incidents:** none recorded
- Regenerate with: `python skills/akinator/scripts/extract_libraries.py --write`

<!-- akinator:generated:end -->

## Why this library

Pure JavaScript zip read and write, with no native build.

## How we use it

Reads plugin archives (`plugin-archive.ts`: every path must stay inside the plugin and entries are inflated as a stream and cut off at the size budget, so a small zip cannot expand into gigabytes). Writes evidence archives with fixed timestamps and order, so equal input gives equal bytes (`deterministic-evidence-archive.ts`). `scripts/package-audit.mjs` and `scripts/labs/verify-release-parity.mjs` also use it.

## Pitfalls and incidents

Nothing recorded. There is no direct `yazl` or `yauzl` dependency; they arrive only through `@vscode/vsce` as dev dependencies.

## Upgrade and security notes

Runtime dependency `^3.10.1`. After a bump run the plugin-archive and evidence-archive unit tests, and check that the archive bytes stay deterministic.

Review when: the dependency is bumped, removed or its imports move.
Last verified: 2026-12-24 against version 1.148.0.
