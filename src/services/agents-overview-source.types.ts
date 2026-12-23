import type { ExtensionState } from '../core/extension-state';
import type { ProcessSupervisorService } from './process-supervisor-service';
import type { ScheduledTaskService } from './scheduled-task-service';
import type { SubAgentCoordinatorService } from './sub-agent-coordinator-service';

/** The four live sources, narrowed to reading them. */
export interface AgentsOverviewSources {
  readonly state: Pick<ExtensionState, 'snapshot' | 'subscribe'>;
  readonly subAgents: Pick<SubAgentCoordinatorService, 'list' | 'subscribe'>;
  readonly processes: Pick<ProcessSupervisorService, 'list' | 'subscribe'>;
  readonly schedules: Pick<ScheduledTaskService, 'list' | 'subscribe'>;
  /** Shown for a run that was resumed after a restart; already translated. */
  readonly resumedRunLabel: string;
}
