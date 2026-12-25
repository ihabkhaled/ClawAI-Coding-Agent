# Resume records are restored and owned by the host (2026-12-25, 1.157.0)

**Found by** a security review of 1.156.0. Written by an agent (Claude Code).

**Why, business.** A privacy choice must hold in every setup. **Why, product.** A resumed run behaves as it started.
**Why, technical.** With project notes on, the run works on a copy of its request, and the route was restored onto the
copy. The journal tool kept only approval receipts from the stored journal.

**Before.** Sub-agents of such a resumed run saw no route. A journal save from a tool call could set the capsule.

**After.**

- The route and conversation are restored onto the registered request and the copy (`restore` in
  `src/services/vscode-runtime-execution.ts`).
- A journal save from a tool call keeps the stored recovery capsule, and cannot create one
  (`withStoredHostRecords` in `src/core/durable-run-journal.ts`).

**Alternatives.** Refusing a tool save that carries a capsule (rejected: a journal it loaded and saved back carries one).

**Correction.** The 1.156.0 record did not hold with project notes on.

**Tests.** `approval-receipt-studio`, `journal-host-records`. Not verified: a real window reload, a live server or model.
