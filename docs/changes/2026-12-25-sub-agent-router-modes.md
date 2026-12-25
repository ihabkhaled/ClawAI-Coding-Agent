# Sub-agents keep the router mode (2026-12-25, 1.155.0)

**Found by** a security review of 1.154.0. Written by an agent (Claude Code).

**Why, business.** A privacy mode that helpers ignore is a promise broken. **Why, product.** Local models only and privacy
first must hold for delegated work. **Why, technical.** The server reads the router mode from the run start; a helper's run
and a composer agent run sent it only when creating the conversation.

**Before.** Those runs were routed as AUTO. A running request took the composer's current mode for its helpers. A
delegated task was refused when the model guessed the identity numbers wrong. Review My Changes could run its reviewers
on a running chat request's route. 1.154.0 said router modes reached sub-agents; they did not.

**After.**

- A helper's run start and a composer agent run start carry the mode.
- A server that cannot take it: no helper is started (plain message); a composer agent run uses the older engine.
- A running request's own route decides, not the composer.
- The client stamps each delegated task with the identity of the run that asked. A real change still blocks it.
- Review My Changes pins the route it showed. A model cannot write that value.

**Alternatives.** Starting the helper as AUTO on an older server (rejected: it drops the user's privacy choice).

**Tests.** `sub-agent-handover`, `sub-agent-epoch-stamp`, `run-queued-agent-attachments`, `review-my-changes-service`.
Not verified: a live server or model, a real editor window.
