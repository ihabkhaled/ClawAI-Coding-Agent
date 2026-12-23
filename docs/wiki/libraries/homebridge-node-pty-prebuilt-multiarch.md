# @homebridge/node-pty-prebuilt-multiarch

<!-- akinator:generated:begin -->
<!-- Facts extracted from the manifests and the source tree. This block
     is rewritten on every run; write outside it. -->

- **Ecosystem:** npm
- **Version:** `^0.14.1`
- **Kind:** runtime
- **Declared in:** `package.json`
- **Used in:** 1 file
  - `src/services/process-supervisor-service.ts`
- **Decisions and incidents:** none recorded
- Regenerate with: `python skills/akinator/scripts/extract_libraries.py --write`

<!-- akinator:generated:end -->

## Why this library

It is the pseudo-terminal package Linux loads. Why homebridge for Linux and not `node-pty`: _Unknown - ask the owner and record the answer._

## How we use it

`src/services/process-supervisor-service.ts` loads it only when `process.platform === 'linux'`. `esbuild.mjs` copies its `prebuilds` folder into `dist/prebuilds`.

## Pitfalls and incidents

`npm ci` fails on Windows with Node 24: its postinstall spawns with `EINVAL` and leaves `node_modules` deleted. Use `npm ci --ignore-scripts` (CI does).

## Upgrade and security notes

Runtime dependency `^0.14.1`. After a bump, build and run the process-supervisor tests on Linux (CI) as well as locally.

Review when: the dependency is bumped, removed or its imports move.
Last verified: 2026-12-24 against version 1.148.0.
