/** The original moments: the run itself and the tool call. */
export const RUN_HOOK_EVENTS = ['run-start', 'run-end', 'before-tool', 'after-tool'] as const;

/** The moments around a run that carry details of their own; see `NewHookEventPayload`. */
export const NEW_HOOK_EVENTS = [
  'approval-requested',
  'interrupt',
  'before-compaction',
  'sub-agent-start',
  'sub-agent-end',
  'model-switch',
] as const;
