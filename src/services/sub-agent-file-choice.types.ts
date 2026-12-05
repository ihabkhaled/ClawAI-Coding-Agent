import type { FileAgentCatalog } from '../core/file-agent.types';
import type { SubAgentTask } from '../core/multi-agent-dag';
import type { SubAgentDefinition } from '../core/sub-agent-definitions';

export interface SubAgentSources {
  readonly fileAgents: () => Promise<FileAgentCatalog>;
  readonly subAgentPresets: () => Promise<readonly SubAgentDefinition[]>;
}

export interface SubAgentChoice {
  readonly task: SubAgentTask;
  readonly preset: SubAgentDefinition | undefined;
}
