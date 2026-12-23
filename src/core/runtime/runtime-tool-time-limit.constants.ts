/** How long one local read may take before it is abandoned. */
export const RUNTIME_READ_TIME_LIMIT_MS = 60_000;

/**
 * Tools whose reads answer from this machine and wait for nobody. A tool that
 * waits for a person, a process, another agent or the network on purpose does
 * not belong here.
 */
export const RUNTIME_TIME_LIMITED_TOOLS: readonly string[] = [
  'knowledge.context',
  'workspace.files',
  'workspace.intelligence',
  'workspace.scan',
];

export const RUNTIME_TOOL_TIME_LIMIT_CODE = 'TOOL_TIME_LIMIT';

export const RUNTIME_TOOL_TIME_LIMIT_MESSAGE =
  'This read did not finish within 1 minute and was stopped. Nothing was changed. Do not repeat it: ask for one folder or one file instead.';
