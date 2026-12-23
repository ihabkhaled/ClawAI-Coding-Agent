# cross-spawn

<!-- akinator:generated:begin -->
<!-- Facts extracted from the manifests and the source tree. This block
     is rewritten on every run; write outside it. -->

- **Ecosystem:** npm
- **Version:** `^7.1.1`
- **Kind:** runtime
- **Declared in:** `package.json`
- **Used in:** 3 files
  - `src/infrastructure/spawn-from-path.ts`
  - `tests/unit/git-hardening.test.ts`
  - `tests/unit/planted-program.test.ts`
- **Decisions and incidents:** none recorded
- Regenerate with: `python skills/akinator/scripts/extract_libraries.py --write`

<!-- akinator:generated:end -->

## Why this library

Windows `.cmd` and `.bat` tools do not spawn through plain `child_process` (fix of 2026-08-15, with inherited host config folders so `gh`, `npm` and `docker` work).

## How we use it

The bounded command runner, the MCP stdio transport, the process terminator and the SDK command tool. It is CommonJS and the CLI and SDK are ES modules, so `esbuild.mjs` adds a `require` shim banner. Its types return the general `ChildProcess`, so the code asserts the narrower stream type.

## Pitfalls and incidents

A new file that calls `spawn` fails `tests/unit/git-hardening.test.ts` until it is listed there (`docs/CI_FAILURES.md`, row 15).

## Upgrade and security notes

Runtime dependency `^7.1.1`, types in `@types/cross-spawn`. After a bump run the command-runner and git-hardening tests on Windows and Linux.

Review when: the dependency is bumped, removed or its imports move.
Last verified: 2026-12-24 against version 1.148.0.
