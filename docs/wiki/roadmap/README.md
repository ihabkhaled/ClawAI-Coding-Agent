# Roadmap

What this answers: what is open, what is planned and what is not approved, as of 1.148.0. Part of the [project wiki](../index.md).

## Homes

- **The roadmap:** [docs/ROADMAP.md](../../ROADMAP.md) (status, open rows, next steps).
- **What is promised and its state:** [requirements register](../requirements/README.md).
- **Proposals, never approved:** [2026-12-05 backlog](../../plans/2026-12-05-feature-backlog.md) and the three [competitor reports](../../parity/competitors-2026-12-claude-codex-cursor.md).
- **Open parity rows:** [docs/parity/PARTIAL_REMAINDERS.md](../../parity/PARTIAL_REMAINDERS.md).
- **Retiring the old chat engine:** [check list](../../plans/2026-11-29-legacy-chat-retirement-checklist.md).

## Open now

1. Desktop control is released and on by default, but needs a published, pinned image and the server setting before anyone can use it ([ADR 0010](../../adr/0010-desktop-computer-use.md)).
2. Eight parity rows wait on the ClawAI backend or a product decision: F093, F095, F097, F098, F099, F100, F101, F108.
3. Features built in the bulk release were unit tested but not all run live: [risks](../risks/README.md).
4. The old chat engine stays until Runtime V2 covers every case; no case is fully closed.
5. Inline Tab completion and CodeLens exist but default to off; the command sandbox is on by default since 1.150.0.
6. Remainders of the 2026-12-30 design and open regression findings: [requirements](../requirements/README.md#decided-or-designed-not-built-2026-12-30).

_Unknown - ask the owner and record the answer._ (Dates for any of the above; none are promised.)

Review when: a release closes an open item, or the owner approves a proposal.

Last verified 2026-12-24.
