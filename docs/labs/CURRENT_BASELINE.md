# Current Coding Agent Laboratory Baseline

> Historical record, captured 2026-08-26 for the 0.64.x line. Today's counts: version 1.148.0, 1009 unit and 17 integration test files, 150 files in the coverage scope; see `docs/TESTING.md`.

Captured on 2026-08-26 before Wave 0 implementation.

| Identity                | Value                                                                 |
| ----------------------- | --------------------------------------------------------------------- |
| Extension source        | `32ffe45ff4534ddcd498cce8863f11d6c3ff5ff2` (Wave 0 plan on `v0.64.2`) |
| Parent platform         | `184f1bed25a2e998e1b4cc8a2d2a6791096ad376`                            |
| Parent recorded gitlink | `0f38df9c` (different from the checked-out extension)                 |
| VS Code                 | `1.135.0`, Windows x64                                                |
| Source checks           | PASS: 167 files, 1,146 tests                                          |
| Coverage                | 94.82% statements, 89.33% branches, 96.31% functions, 95.23% lines    |
| Extension host          | PASS: development extension activated and exited 0                    |
| Playwright              | FAIL: 39 passed, six deterministic stale screenshot failures          |
| Installed extension     | `clawai.clawai-coding-agent@0.64.2`                                   |

This baseline does not prove installed-VSIX behavior for a Wave 0 candidate.
Live backend/provider, competitor, soak, and self-hosting evidence is absent.

## Wave 0 source candidate

The settled 0.64.3 source passes format, lint, strict typecheck, absolute-path
scan, the 39-file critical coverage scope, 167 test files with 1,147 tests,
build, package audit, VS Code 1.135.0 extension-host activation, 45 Playwright
tests, and the production dependency audit. Artifact and installed-profile
identity are recorded after the source commit is frozen.

| Candidate identity   | Value                                                                  |
| -------------------- | ---------------------------------------------------------------------- |
| Clean source commit  | `82e531047abf0e846472fa1b704c156586aec983`                             |
| VSIX                 | `clawai-coding-agent-0.64.3.vsix`                                      |
| VSIX SHA-256         | `da65ab0c75ddc90fbb4aaa758ef77dc3e18865a1166becb65fc9b691a6a6b900`     |
| Installed profiles   | PASS: operator and verifier report `clawai.clawai-coding-agent@0.64.3` |
| Installed activation | PASS: both isolated profiles activate in VS Code 1.135.0 and exit 0    |
| Local release parity | PASS: no failures; tag and remote release are `BLOCKED_EXTERNAL`       |

Review when: `vitest.config.ts` coverage include, `scripts/labs/*` or `docs/labs/READINESS_INPUT.json` changes, or a new lab evidence round is recorded.
Last verified: 2026-12-24 against version 1.148.0 (the numbers above are the 2026-08-26 record, not today's).
