# 0032. Outside reading is asked for only after the conversation is marked

Status: accepted, 2026-12-31. Written down 2026-12-31.

## Why

- **Product:** a pasted link or a long file should work in the agent as it does in the web chat.
- **Technical:** that text is written by others and can carry instructions. The server cannot see whether a client asks
  before changes, so the client has to declare it (`src/core/outside-reading.ts`, `src/core/web-text.ts`).

## Decisions

1. The client sends `outsideReading` only to a server that names it, and marks the conversation before the run starts.
2. Bypass mode never sends it, because it does not ask.
3. A pasted link is read by the server only for a run that cannot write. A run that may write has the web tool, which is
   approved per call.
4. Nothing widens: no new tool, permission or approval shortcut.
5. The command line and the SDK ask only in `plan` mode, and only for `typedWords`: the `-p` argument (or prompt
   file) and a chat line. Piped text, schema questions and a helper's task are never sent. They have no file
   attachment except images, so there is no large file to read.
6. A plain web page is not read by this field: the server reads platform links only. Pages are the job of web
   research and the web tool.

## Consequences

- Attaching a file to a run that may write makes its later changes ask.
- The server side is the parent project's ADR-345.
- Tests: `tests/unit/outside-reading.test.ts`, `tests/unit/outside-reading-headless.test.ts`.
