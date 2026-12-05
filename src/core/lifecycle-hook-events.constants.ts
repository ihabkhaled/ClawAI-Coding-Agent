/**
 * The moments added beyond the original four hook events (`run-start`,
 * `run-end`, `before-tool`, `after-tool`, all in `./lifecycle-hook`).
 *
 * This list is new-files-only on purpose: wiring it into `HOOK_EVENTS` and
 * `lifecycleHookSchema` in `./lifecycle-hook.ts`, and firing these events from
 * the approval, interrupt, compaction and sub-agent code that already exists,
 * is a separate change to a file this one does not touch.
 */
export const NEW_HOOK_EVENTS = [
  'approval-requested',
  'interrupt',
  'before-compaction',
  'sub-agent-start',
  'sub-agent-end',
] as const;
