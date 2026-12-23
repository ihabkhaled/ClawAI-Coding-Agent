# node-pty

<!-- akinator:generated:begin -->
<!-- Facts extracted from the manifests and the source tree. This block
     is rewritten on every run; write outside it. -->

- **Ecosystem:** npm
- **Version:** `^1.1.0`
- **Kind:** runtime
- **Declared in:** `package.json`
- **Used in:** 1 file
  - `src/services/process-supervisor-service.ts`
- **Decisions and incidents:** none recorded
- Regenerate with: `python skills/akinator/scripts/extract_libraries.py --write`

<!-- akinator:generated:end -->

## Why this library

`process-supervisor-service.ts` keeps dev servers and long jobs in a pseudo-terminal. `node-pty` ships Windows and macOS prebuilds. Why two pty packages: see the homebridge page.

## How we use it

`src/services/process-supervisor-service.ts` imports it on every system except Linux (`process.platform !== 'linux'`). `esbuild.mjs` copies its `prebuilds` folder into `dist/prebuilds`.

## Pitfalls and incidents

`node-pty` refuses every named signal on Windows, so there a stop closes the console at once. Windows Smart App Control can block `.node` binaries and stop local test runs; CI is then the gate (`docs/TESTING.md`). If a native `build/Release` folder exists, `npm run build` stops with "No loader is configured for .node files": delete that `build/` folder and never supply a native build (`skills/setup-a-fresh-worktree/SKILL.md`).

## Upgrade and security notes

Runtime dependency `^1.1.0`. Install with `npm ci --ignore-scripts`. After a bump check `dist/prebuilds` is filled by `npm run build` and run the process-supervisor tests.

Review when: the dependency is bumped, removed or its imports move.
Last verified: 2026-12-24 against version 1.148.0.
