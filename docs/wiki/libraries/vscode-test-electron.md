# @vscode/test-electron

<!-- akinator:generated:begin -->
<!-- Facts extracted from the manifests and the source tree. This block
     is rewritten on every run; write outside it. -->

- **Ecosystem:** npm
- **Version:** `^3.1.0`
- **Kind:** dev
- **Declared in:** `package.json`
- **Used in:** 3 files
  - `scripts/run-extension-tests.mjs`
  - `scripts/run-installed-extension-tests.mjs`
  - `tests/vscode-e2e/vscode-harness.ts`
- **Decisions and incidents:** none recorded
- Regenerate with: `python skills/akinator/scripts/extract_libraries.py --write`

<!-- akinator:generated:end -->

## Why this library

Runs the extension inside a real VS Code to prove activation.

## How we use it

`npm run test:host` builds and runs `scripts/run-extension-tests.mjs`; it downloads the newest stable VS Code, or the version in `CLAW_TEST_VSCODE_VERSION`. `scripts/run-installed-extension-tests.mjs` uses it for the installed-VSIX lane.

## Pitfalls and incidents

CI runs it under `xvfb-run`; the script retries once, the workflow adds no retry. Never run it in a visible window on a developer machine (`docs/TESTING.md`, rule 19 in `docs/RULES.md`).

## Upgrade and security notes

Dev dependency `^3.1.0`. After a bump run the host lane on GitHub.

Review when: the dependency is bumped, removed or its imports move.
Last verified: 2026-12-24 against version 1.148.0.
