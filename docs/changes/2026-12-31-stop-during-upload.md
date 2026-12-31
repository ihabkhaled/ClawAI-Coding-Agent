# 2026-12-31: Stop during an upload, and the preview in script output

Asked by: the owner (end-to-end proof of links, attachments and big files). Version: 1.190.0.

## Before

- Stop while `init`, `complete` or a small upload was in flight cancelled the connection. The server still finished,
  nobody held the id, and the file or upload session stayed on the account.
- `stream-json` and the SDK passed `model.preview` events on, although the preview is for a live screen and may be
  withdrawn.

## After

- Those three requests are not cancelled. Stop returns at once and the file or session is deleted when the answer
  arrives. Pieces of a large file are still cancelled at once.
- `model.preview` is dropped from command line and SDK events. The panel is unchanged.

## Why

A file the person stopped sending must not be kept, and a script's log must not hold text that was withdrawn.

## Limits

- A small upload (4 MiB or less) keeps sending after Stop until it finishes.
- If the window closes before the server answers, nothing deletes the file.

## Tests

`big-attachment-upload.e2e.test.ts` (50 MiB with a broken piece, a dropped connection and an expired token; Stop at
each stage) and `links-effort-preview.e2e.test.ts`, both against a fake server on a real socket. Not run against a
real server or in a real editor. No paid call.
