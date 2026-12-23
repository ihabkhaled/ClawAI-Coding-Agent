# 0020. A workspace search answers within a time limit with what it found

Status: accepted, 2026-12-23 (1.148.0).

It replaces the 5 minute read limit of 1.127.0 for local reads.

## Why

- **Business:** a follow-up that hangs on "searching the workspace" until the run dies loses the user's trust and the run's work.
- **Product:** on a slow disk or a large project the agent used to read files one by one with no limit; narrower searches were refused.
- **Technical:** the cause was a search that opened files sequentially with no bound (commit message of 1.148.0 and [CHANGELOG](../../CHANGELOG.md)). The earlier
  limit was a candidate count, not a time (`src/infrastructure/workspace-scan.constants.ts` explains why a count read as proof of absence).

## Decisions

1. **A search reads many files at once and answers within 20 seconds** (`WORKSPACE_SCAN_TIME_LIMIT_MS`) with what
   they found. The output says how many files were scanned, so a saturated search is visible and never reads as proof of absence. The editor
   gives no partial file list, so when listing alone takes that long the tool answers with a request to name one folder.
2. **A search or listing can name one folder, or one file.**
3. **A local file tool that does not answer is stopped after one minute** (`RUNTIME_READ_TIME_LIMIT_MS`, `src/core/runtime/runtime-tool-time-limit.constants.ts`)
   with a message that tells the agent to ask for one folder or one file. Time spent waiting for the user does not count. Commands,
   changes and tools that wait on purpose are not limited this way.
4. **A model's search pattern is stopped after 2 seconds** (1.133.0, unchanged).

## Consequences

- Tests: `tests/unit/workspace-search-slow-disk.test.ts` and `tests/unit/follow-up-chain.test.ts` (30 follow-ups through slow files, hung reads, a cut stream and bad calls).
- Lesson and next time: [memory](../../memory/README.md), "a search that depended on disk speed".
- Both numbers are constants today. Whether they should be user settings: _Unknown - ask the owner and record the answer._
