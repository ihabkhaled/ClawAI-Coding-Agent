import type { AgentPermissionMode } from './permission-modes.types';
import type { AgentToolCategory } from './workspace-toolkit.types';

export const AGENT_PERMISSION_MODES: readonly AgentPermissionMode[] = [
  'plan',
  'ask',
  'accept-edits',
  'autonomous-scoped',
  'strict',
];

/**
 * Everything a mode-gated run may use unless the caller narrows it. The newer
 * categories (`http`, `http-write`, `browser`, `shell`, `agents`, `ssh`, `contract`) are NOT here:
 * each needs its own flag (a host list, a second switch, `--max-agents`
 * or an explicit `--allow-tools`), so a permission mode never widens a run to them.
 */
export const AGENT_ALL_TOOL_CATEGORIES: readonly AgentToolCategory[] = [
  'read',
  'write',
  'command',
  'git',
  'git-write',
  'mcp',
];

/** What plan mode leaves: inspection only, nothing that changes anything. */
export const AGENT_PLAN_TOOL_CATEGORIES: readonly AgentToolCategory[] = ['read', 'git', 'http'];

/** Categories whose calls are asked about when no table row decides them. */
export const AGENT_ASKED_TOOL_CATEGORIES: readonly AgentToolCategory[] = [
  'command',
  'git-write',
  'http-write',
  'shell',
  'browser',
  'agents',
  'ssh',
  'contract',
];
