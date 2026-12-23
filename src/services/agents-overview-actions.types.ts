import type { AgentCoordinator } from './agent-coordinator';
import type { AgentsOverviewSource } from './agents-overview-source';
import type { VscodeRuntimeStudio } from './vscode-runtime-studio';

export interface AgentsOverviewActionDependencies {
  readonly source: Pick<AgentsOverviewSource, 'forgetResumedRun' | 'rows'>;
  readonly coordinator: Pick<AgentCoordinator, 'cancel'>;
  readonly studio: Pick<VscodeRuntimeStudio, 'cancel'> & {
    readonly processes: Pick<VscodeRuntimeStudio['processes'], 'list' | 'reveal' | 'terminate'>;
    readonly schedules: Pick<VscodeRuntimeStudio['schedules'], 'list' | 'remove'>;
    readonly subAgents: Pick<VscodeRuntimeStudio['subAgents'], 'cancel'>;
  };
}
