# typescript

<!-- akinator:generated:begin -->
<!-- Facts extracted from the manifests and the source tree. This block
     is rewritten on every run; write outside it. -->

- **Ecosystem:** npm
- **Version:** `6.0.3`
- **Kind:** dev
- **Declared in:** `package.json`
- **Used in:** 2 files
  - `tests/unit/sdk-types-config.test.ts`
  - `tests/unit/sdk-types-surface.test.ts`
- **Decisions and incidents:** none recorded
- Regenerate with: `python skills/akinator/scripts/extract_libraries.py --write`

<!-- akinator:generated:end -->

## Why this library

Type checking only: `tsc --noEmit` (`npm run typecheck`); esbuild does the emit. Why the exact pin: _Unknown - ask the owner and record the answer._

## How we use it

`tsconfig.json` is `strict`, target ES2022. `tsconfig.sdk-types.json` emits the SDK declarations (`scripts/emit-sdk-types.mjs`).

## Pitfalls and incidents

Nothing recorded.

## Upgrade and security notes

Dev dependency pinned at `6.0.3`. After a bump run `npm run typecheck`, `npm run lint` (typescript-eslint must support the version) and `npm run build`.

Review when: the dependency is bumped, removed or its imports move.
Last verified: 2026-12-24 against version 1.148.0.
