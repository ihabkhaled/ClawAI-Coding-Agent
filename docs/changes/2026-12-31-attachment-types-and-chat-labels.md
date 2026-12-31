# Attachment types, chat labels and donut legend (2026-12-31)

Requested by the owner after the finish test round.

## Why

- **Business:** a file the web app takes must not be refused in the editor.
- **Product:** audio, phone video and iPhone photos are everyday files; English labels and a loose legend look broken.
- **Technical:** the panel (`media/chat.js`) and the host (`src/core/chat-attachment.ts`) kept separate type lists that
  drifted; the legend placed its swatch from an estimated text width.

## Before and after

- Before: the panel refused all audio; both refused MKV, 3GP, M4V, HEVC, Opus, HEIC, AVIF, TIFF and BMP.
- After: one list in both places, held equal by `tests/unit/chat-attachment.test.ts`. HEIC and TIFF show a file icon.
  The server still virus-scans every upload before use; only the client's type check changed.
- Six labels are translated in 12 languages; the French "Answer" has its accent.
- Legend swatches share one column and words start beside it (`start` on a text shape).

## Alternatives

- Send the list from the host to the panel: rejected for now, it adds a message for a list the test already holds equal.

## Not proven

No real editor, real server or live upload. Converting stills, and removing their details, is the server's work
(its own tests prove that HEIC, AVIF, TIFF and BMP lose their location data).

Results: [QA record](../qa/2026-12-31-release-1.197.0.md).
