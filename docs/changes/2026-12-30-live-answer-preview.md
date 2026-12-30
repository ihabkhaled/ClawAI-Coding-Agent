# Live answer preview (1.185.0)

- Requested by: the owner, 2026-12-30.
- Intent: see the answer while the model writes it, instead of silence and then one block.
- Before: the panel showed nothing of an answer until `model.delta`.
- Now: it also shows `model.preview` text, dimmed, under the answer. `model.delta`, a tool request, the end of the
  run and Stop remove it. The preview is never part of the answer, the result, copy, bookmarks, history or logs.
- Server: off by default behind `chat.agentPreviewEnabled` until a security review passes. Billing, quota and refunds are
  unchanged, except that a Stop also charges the words the preview had shown. Decision: ADR-337 in the ClawAI monorepo.
- Old extensions ignore the unknown event type and behave as before.
- Not chosen: adding preview text to the answer itself (text once shown could not be taken back).
- Verification: `tests/unit/runtime-answer-preview.test.ts`. Not run in a real editor window, and not against a live
  server.
- Would make this stale: a change to how the event reducer treats unknown event types, or to the preview payload.
