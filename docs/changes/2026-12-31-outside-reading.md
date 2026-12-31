# 2026-12-31: pasted links and large attachments in agent runs

Asked by: the owner (harness backlog of 2026-12-30). Version: 1.189.0.

## Before

A link pasted into a run did nothing on the server, and an attachment too large for the model was cut.

## After

| Run                        | Pasted `http(s)://` link                  | Large attachment |
| -------------------------- | ----------------------------------------- | ---------------- |
| Chat question (read-only)  | Read by the server                        | Read in parts    |
| Run that may change files  | Not read by the server; the web tool asks | Read in parts    |
| Bypass mode, or old server | As before                                 | As before        |

Every run that asks for this marks the conversation first, so later changes and commands are put to the person, in
every mode that can ask. The mark is kept with the conversation and is never taken back.

In the command line and the SDK this happens only with `--permission-mode plan` (`permissionMode: 'plan'`), from the
task the caller gave, never from piped text.

Only platform links (video and similar) are read this way. A plain page is read by web research or the web tool.

## Why

Text in a page, a video or a file can carry instructions. No tool or permission was added
([ADR 0032](../adr/0032-outside-reading-is-asked-for-only-after-the-conversation-is-marked.md)).

## Note

An attachment in a run that may change files now makes changes ask, even when the file was small.

## Tests

`outside-reading.test.ts`, `runtime-chat.test.ts`, `run-queued-agent-attachments.test.ts`,
`approval-receipt-studio.test.ts`, `outside-reading-headless.test.ts`. No live or paid run.
