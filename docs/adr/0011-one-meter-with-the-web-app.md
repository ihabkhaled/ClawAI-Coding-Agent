# 0011. Presence, limits and sign-in follow the web app's one meter

Status: accepted, 2026-11-30. Requested by the owner (shared-meter program, batch E1).

## Why

- **Business:** the extension and CLI must use the same tokens, requests, limits and credit as the web app, show
  the person online, and never let one side spend what the other has used up.
- **Product:** a refused run must say which limit it hit and how to clear it; the numbers must match the billing
  page.
- **Technical:** the backend ends a credit-refused run as `run.paused`, which no client treated as an end; the
  editor reopened the closed stream without delay or bound.

## Decisions

1. **Presence in the editor is "signed in and running", focused or not**, every 60 s. One window beats for all of
   them through a small lease file in global storage. Alternative rejected: every window beating (N times the
   traffic for the same fact), and `globalState` as the lease (it is not refreshed across windows).
2. **The CLI reports presence only for an interactive run** (terminal on stdin and stderr, no CI variable). When
   it cannot be told apart, nothing is sent. The SDK never decides for an embedder (`reportPresence`, default off).
3. **`run.paused` joins the one terminal list.** It maps to the `failed` status with its reason. Alternative
   rejected: a resumable "paused" state, which has no resume route on the server.
4. **A cleanly closed stream is reopened with a pause, at most 10 times in a row without anything new**; new
   events, a connection that stayed open 15 s or a tool still running start the count again.
5. **One table of refusal codes** (`src/core/limit-refusal.constants.ts`) drives retry, fallback, wording and the
   action. Account-wide limits never try another model.
6. **The CLI signs in once per credential** and ends its password session after the exchange.
7. **After a run ends, `RUN_TERMINAL` is not the answer**: the stream's ending is.

## Consequences

- Two new requests: the heartbeat and `GET /credit/me`, both tolerant of older servers.
- The server still creates the exchanged CLI session with the `VSCODE` kind; telling it apart needs a server
  change.
