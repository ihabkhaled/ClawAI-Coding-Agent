# 0026. Web research is Automatic and creation tools are on by default

Status: accepted, 2026-12-29, shipped in 1.178.0. Replaces part of
[ADR 0017](0017-whatever-spends-sends-or-watches-is-off-until-the-user-turns-it-on.md): file and media creation are
no longer off by default. Every other item of ADR 0017 stands. Written down 2026-12-30.

Requested by the owner, 2026-12-29 and 2026-12-30.

## Why

- **Product:** the agent decides when to search, as the web chat does (owner, 2026-12-29).
- **Creation tools on:** the owner chose this on 2026-12-29. No reason beyond that choice is recorded.

## Decisions

1. Web research is **Automatic** by default: the agent is offered `workspace.web`. **Off** removes it.
2. `clawAI.tools.createFilesEnabled` and `clawAI.tools.mediaCreationEnabled` default to `true` (both machine scope).
3. An image, a recording or a video is always asked about, under Bypass too. Plain files follow the ordinary rules.
4. Automatic alone no longer marks a conversation as holding web text; it is marked once the web was really read.

## Consequences

- A user who does nothing now has tools that can search and create. Paid media is stopped by a question, not by a switch.
- Searching sends the query to the research service without a question in Auto Edit and Auto.
- Tests: `tests/unit/owner-web-and-media-answers.test.ts`, `tests/unit/runtime-web-mode.test.ts`.
