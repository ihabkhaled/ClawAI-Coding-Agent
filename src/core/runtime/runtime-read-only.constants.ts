/**
 * The only tools a read-only run is offered, and only their local reads.
 *
 * A plain chat never had tools, so the list is what helps answer a question
 * about the open workspace and nothing that leaves the machine: no web, no
 * browser, no command, no sub-agent. A new tool stays out until it is named here.
 */
export const READ_ONLY_RUN_TOOLS: ReadonlySet<string> = new Set([
  'knowledge.context',
  'workspace.files',
  'workspace.git',
  'workspace.intelligence',
  'workspace.notebook',
]);
