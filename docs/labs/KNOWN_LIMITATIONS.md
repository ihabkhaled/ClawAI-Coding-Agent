# Known Laboratory Limitations

- Legacy Runtime V2 journals without a 0.64.4 recovery capsule fail closed instead of resuming.
- The current prompt admission heuristic is not a durable structured requirement ledger.
- Vitest coverage enforces 85% on the files listed in the `coverage.include` of `vitest.config.ts` (150 files on 2026-12-24), but is not whole-tree coverage. `npm run coverage:scope` (`scripts/labs/verify-coverage-scope.mjs`) fails if one of its 19 named critical files, or any file under `src/core/runtime/`, is missing from that list.
- No committed chaos, fuzz, mutation, broad scale, resource-pressure, 8-hour, or 24-hour lane exists.
- Live provider/backend experiments require synthetic non-production credentials.
- Codex and Claude differential runs require current authorized products and official documentation.
- Public GitHub release, Marketplace publication, push, and production deployment remain approval gates.

Review when: `vitest.config.ts` coverage include, `scripts/labs/*` or `docs/labs/READINESS_INPUT.json` changes, or a new lab evidence round is recorded.
Last verified: 2026-12-24 against version 1.148.0 (the numbers above are the 2026-08-26 record, not today's).
