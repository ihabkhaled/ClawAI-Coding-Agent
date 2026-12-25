# A resumable run's journal is the host's (2026-12-25, 1.158.0)

**Found by** the author while fixing 1.157.0. Written by an agent (Claude Code).

**Why, business.** A resume must do what the user started. **Why, product.** A Plan run resumes as Plan, on the same
request. **Why, technical.** A `runtime.journal` save replaced the stored journal except receipts and the capsule, so the
model could write the request, agent mode, state, tool call records and fingerprints a resume reads.

**After.** When the stored journal has a recovery capsule, a tool save takes only `labels`, `pinned`,
`evidenceReferences`, `compactedContext`, `planReference`, `planRevision` and `taskGraphReference`. Everything else
stays as stored (`withStoredHostRecords` in `src/core/durable-run-journal.ts`). A journal without a capsule stays the
model's, and still cannot gain a capsule or receipts.

**Alternatives.** A list of protected fields (rejected: a field added later would be writable by default). Refusing the
save (rejected: saving notes is a real use).

**Not changed.** The tool can still delete a journal; a deleted run is not resumed.

**Tests.** `journal-host-records`. Not verified: a real window reload, a live server or model.
