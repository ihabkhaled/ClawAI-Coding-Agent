# 0027. Ask where it matters: plain reads and web search run, paid media always asks

Status: accepted, 2026-12-29 (1.176.0) and 2026-12-30 (1.178.0). Written down 2026-12-30.

## Why

- **Technical:** a card for every file opened is approved without being read, which makes the cards that matter easier
  to wave through (`src/core/plain-read.ts`).
- **Money:** an image, a recording or a video costs the user (`src/core/policy-v2.ts`, `paidMediaDecision`).
- **Product:** web search does not ask in Auto (owner, 2026-12-30).

## Decisions

1. In Ask mode a named read, list, stat or binary-metadata of ordinary workspace files runs without a card. Search and
   glob still ask, as do secret files, documents and recordings (they are sent out to be read), another workspace
   folder and anything a written policy names. Strict is unchanged.
2. "Allow for this run" covers only an ordinary `workspace.files` write that Ask mode stopped for by default. It ends
   with the run.
3. `workspace.web` `search` does not ask in Auto Edit and Auto. `fetch`, `crawl` and `extract` ask as before.
4. Paid media is `PAID_MEDIA_APPROVAL_REQUIRED`: immutable, in every mode that allows it at all.

## Consequences

- Fewer cards in Ask mode. A file the shipped secret list does not know is now read without a question.
- Tests: `tests/unit/plain-read-approval.test.ts`, `tests/unit/approval-for-run.test.ts`,
  `tests/unit/owner-web-and-media-answers.test.ts`.
