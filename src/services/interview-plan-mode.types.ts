import type { AgentMode } from '../core/agent-mode.types';

export interface InterviewPlanModePorts {
  readonly agentMode: () => AgentMode;
  readonly selectAgentMode: (mode: AgentMode) => Promise<void>;
  readonly notice: (message: string) => Promise<void>;
}
