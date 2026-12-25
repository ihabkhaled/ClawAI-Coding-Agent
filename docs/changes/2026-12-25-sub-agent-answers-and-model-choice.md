# Sub-agent answers and model choice (2026-12-25, 1.154.0)

**Found by** the live round of the new engine, on production. Written by an agent (Claude Code).

**Why, business.** A sub-agent on an unpicked model can cost money the user did not choose to spend.
**Why, product.** Delegating is useless when the answer is lost. **Why, technical.** The parent's route and the
child's answer were never handed over.

**Before.** A sub-agent ran on AUTO or on a model the parent model named. Its answer was dropped. A picked model that
was gone was silently replaced by AUTO.

**Correction (1.155.0).** A router mode did not reach sub-agents in this release. See
[sub-agents keep the router mode](2026-12-25-sub-agent-router-modes.md).

**After.**

- A sub-agent runs as the user routed the parent (`src/services/sub-agent-handover.ts`).
- The answer reaches the parent. Partial and shortened answers are marked; together they use at most a quarter of the
  run's tool result limit. Text a child read from outside marks the parent, so later writes ask.
- A gone pick stays picked, is named in a warning and the send is refused. Nothing picked sends AUTO.
- A file made in chat offers Open and Save as (`src/services/chat-file-offer.ts`).
- One card for an app question. The model list reads every page, at most 25.

**Alternatives.** Falling back to AUTO for a gone model (rejected: it can spend on a model the user did not choose).

**Limits.** The file offer is a notification: once dismissed the file is only on the web. The `@clawai` chat
participant does not offer it.

**Tests.** `sub-agent-handover`, `chat-file-offer`, `model-catalog-client`, `runtime-sub-agent-executor-failure-reason`,
`agent-data-service`, `configuration-service`. Not run in a signed-in real editor.
