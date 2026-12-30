# 0029. Every new chat or window opens with the progress board

Status: accepted, 2026-12-30.

## Why

- **Product:** the owner works in several windows and wants the same picture from each, without asking.
- **Before:** rule 31 covered progress answers only, so a new chat started without the board.

## Decisions

1. The first reply of every new chat or window opens with the board, bars and percentages.
2. `CLAUDE.md`, `AGENTS.md`, `CODEX.md`, `GEMINI.md` and the Copilot instructions carry one identical sentence.
3. The drawing tool and the session hook live in the ClawAI monorepo (ADR-336 there). This repository keeps no copy,
   because it must build and release alone.

## Consequences

- A session opened in this folder alone relies on its instruction file; no hook prints the board there.
- Tests: `tests/unit/board-notice.test.ts`.
