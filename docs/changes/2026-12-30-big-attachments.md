# Bigger attachments, uploaded in pieces

Date: 2026-12-30. Asked by: the owner.

Before: 25 MiB per file, 50 MiB per message, each file in one request.
After: 50 MiB per file (the server's cap), 100 MiB per message; a file over 4 MiB goes up in 3 MiB
pieces, each tried up to 4 times; a failed or cancelled upload deletes its session.

Business: people attach videos and large documents, as they do in other assistants.
Product: same paperclip, paste and drop; only the limits moved.
Technical: `src/backend/file-client.ts` uses the web app's chunked routes. Scanning stays on the server
(rule 73 of the platform): the assembled file is scanned before `complete` answers. Zero data retention
refuses every upload route.
Alternative rejected: one larger request, which restarts from zero and outlasts the request timeout.
Request queue: `src/core/generation-queue.ts` refused any message over 30 MiB, even with nothing waiting. Its limit is now
the size one message may have, so a full message fits; a second large one waiting behind it is still refused.
Not done: above 50 MiB needs a server limit change. Links already work through Automatic web search.

Tests: `tests/unit/file-client.test.ts`, `tests/unit/chat-attachment.test.ts`,
`tests/unit/generation-queue-full-message.test.ts` (a full message is accepted by an idle queue); the Playwright limit
case was updated. No live upload against a server was run.
