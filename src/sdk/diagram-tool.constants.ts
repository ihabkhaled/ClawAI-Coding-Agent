import type { AgentToolCategory } from './workspace-toolkit.types';

/** Making the text is a read; writing the file needs the same `write` grant as any other file. */
export const DIAGRAM_TOOL_OPERATIONS: Readonly<Record<string, AgentToolCategory>> = {
  formats: 'read',
  render: 'read',
  create: 'write',
};
