/** The tools whose arguments are a command, a script or a database statement. */
export const DESTRUCTIVE_CALL_TOOLS: ReadonlySet<string> = new Set([
  'workspace.command',
  'workspace.shell',
  'workspace.process',
  'process.watch',
  'workspace.container',
  'workspace.services',
  'workspace.database',
]);

export const DESTRUCTIVE_CALL_MAX_DEPTH = 6;
