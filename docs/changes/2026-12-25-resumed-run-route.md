# A resumed run keeps its route (2026-12-25, 1.156.0)

**Found by** a security review of 1.155.0. Written by an agent (Claude Code).

**Why, business.** A privacy choice must survive a window reload. **Why, product.** Local models only holds for the whole
run. **Why, technical.** The recovery capsule kept the provider and model but not the router mode, and the resumed request
carried neither, so its sub-agents started as AUTO.

**Before.** After a reload, sub-agents of the resumed run ignored the mode and the picked model. They could also read the
route of another request started meanwhile. The resumed run itself was not affected: it is followed, not started again, so
the server keeps its mode.

**Correction (1.157.0).** With project notes on this did not hold. See
[resume records](2026-12-25-resume-records-host-owned.md).

**After.**

- The capsule stores `routingMode` next to provider and model (`src/core/durable-run-journal.ts`).
- The resume restores route and conversation before the run is registered, and its helpers find that request, not a newer
  one.
- A journal without the mode is unknown, never AUTO: sub-agents run only when the composer shows local models only,
  otherwise they are refused with a message.

**Alternatives.** Taking the composer's mode whatever it is (rejected: it may be weaker than the run's). Accepting privacy
first for an unknown run (rejected: the run may have been local only).

**Limits.** An extension older than 1.156.0 cannot read a journal that has the new field.

**Tests.** `approval-receipt-studio`, `sub-agent-handover`, `runtime-studio-runs`. Not verified: a real window reload, a
live server or model.
