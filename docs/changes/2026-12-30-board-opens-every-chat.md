# Every new chat opens with the progress board

Process change, 2026-12-30. Requested by the owner. No release, no runtime behaviour.

## Why

A new window started without the board, although it is how this project reports.

## Behaviour

Rule 31 now covers the first reply of every chat. The line is in all five instruction files
([ADR 0029](../adr/0029-every-new-chat-opens-with-the-progress-board.md)).

## Verified

`tests/unit/board-notice.test.ts`. Whether a given reply shows the board cannot be tested.
