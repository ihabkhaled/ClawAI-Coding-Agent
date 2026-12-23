# Project

What this answers: where the project stands at 1.148.0, how it is delivered, who decides, and what is blocked. Part of the [project wiki](../index.md).

## Status

- **Version:** 1.148.0, built 2026-12-23. Every push to `main` is a release (`docs/RULES.md` rule 30, `npm run ship`). 1.128.0, 1.146.0 and 1.147.0 were never published; 1.113 is not in the changelog.
- **Size:** 152 commands, 84 settings, 12 views, 49 registered feature files, 94 feature pages, 24 ADRs, 8 JSON schemas, 1,024 test files in `tests/unit/` ([requirements](../requirements/README.md), section 1).
- **Parity:** 99 of 108 rows done, 9 partial, none missing. Eight wait on the ClawAI backend or a product decision; F030 is built and off.
- **Not run live for 1.148.0:** a sign-in from the extension to any platform, real paid models, macOS, page tests in Firefox, Chrome or Edge, and the translations were not reviewed by native speakers (`CHANGELOG.md`, [risks](../risks/README.md)).

## Milestones

| Period                   | Versions       | What                                                                                         |
| ------------------------ | -------------- | -------------------------------------------------------------------------------------------- |
| 2026-07-27 to 2026-08    | 0.1 to 0.64    | Account, chat, context, edits, then Runtime V2 and the long hardening                        |
| 2026-09                  | 0.65 to 1.84   | The parity program: one feature per release, finished at 1.84.0                              |
| 2026-09-30 to 2026-10    | 1.85 to 1.103  | Secure defaults, headless CLI and SDK, release automation, opt-in tools                      |
| 2026-11                  | 1.104 to 1.116 | Project knowledge, documents, audio and video, the security incident and the knowledge layer |
| 2026-11-28 to 2026-11-30 | 1.117 to 1.139 | Wiki, Cloud default, resilience, network hardening                                           |
| 2026-12                  | 1.140 to 1.148 | Repositories only narrow, the licence, the bulk feature release                              |

The full story is the [timeline](../history/timeline.md).

## How work is delivered

- One change per commit on `main`; a hook and a CI gate check it ([docs/RULES.md](../../RULES.md), [docs/CI_FAILURES.md](../../CI_FAILURES.md)).
- Every change updates the docs it makes stale, and Akinator checks that ([ADR 0009](../../adr/0009-akinator-runs-on-every-change.md)).
- Parallel agents work in separate worktrees ([skills/orchestrate-parallel-agents](../../../skills/orchestrate-parallel-agents/SKILL.md)).

## Owner

The owner decides every product, business, security and release question for the extension (owner answer, 2026-11-28). Business questions the docs cannot answer are marked as unknown on each page.

## Blocked on the owner

1. Turning on desktop control after the abuse-case run ([ADR 0010](../../adr/0010-desktop-computer-use.md)).
2. Whether to make the search time limits settings ([ADR 0020](../../adr/0020-a-workspace-search-answers-within-a-time-limit-with-what-it-found.md)).
3. Native-speaker review of the translations.
4. GitHub Support purge of old pull-request references after the 2026-11-28 history rewrite.
5. The open questions at the end of each [feature page](../features/README.md).

## Where the code and tests are

`src/`, `tests/`, `scripts/` (the ship and check tools), `.github/workflows/` (CI and release).

Review when: a release is published, a parity row changes, or a blocker is cleared.

Last verified 2026-12-24.
