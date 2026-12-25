import { effortBudget } from '../core/effort-mode';
import { runtimeToolInputSchemas } from '../core/runtime/runtime-tool-input-schemas';
import { fitAnswers } from '../services/sub-agent-handover';

import type { ToolDefinition, ToolInvocation } from '../core/runtime/runtime-tool-contracts';
import type {
  RuntimeToolExecutionOutput,
  RuntimeToolExecutorPort,
} from '../services/runtime-tool-dispatcher';
import type { SubAgentCoordinatorService } from '../services/sub-agent-coordinator-service';

export const subAgentToolDefinition: ToolDefinition = {
  schemaVersion: '2.0',
  name: 'runtime.agents',
  version: '2.0.0',
  description: 'Run a bounded dependency graph of scoped coding sub-agents.',
  operations: ['run'],
  riskClasses: ['process', 'workspace-write', 'git-mutate'],
  targetIds: ['target:workspace'],
  inputSchema: runtimeToolInputSchemas.agents,
};

/**
 * The identity numbers are the host's, never the model's: a model can only guess
 * them. Each task takes those of the run that asked, so a change of account,
 * workspace, target or policy before a task starts still blocks it. Any other
 * shape is left for the schema to refuse.
 */
function stampedEpochs(graph: unknown, epochs: ToolInvocation['epochs']): unknown {
  if (graph === null || typeof graph !== 'object' || !('tasks' in graph)) return graph;
  const { tasks } = graph;
  if (!Array.isArray(tasks)) return graph;
  return {
    ...graph,
    tasks: tasks.map((task: unknown) =>
      task !== null && typeof task === 'object' ? { ...task, epochs } : task,
    ),
  };
}

export class SubAgentToolExecutor implements RuntimeToolExecutorPort {
  constructor(
    private readonly coordinator: SubAgentCoordinatorService,
    /** The parent run's tool result limit; the lowest effort's when unsaid. */
    private readonly resultBytes: () => number = () => effortBudget('LOW').maxToolResultBytes,
  ) {}

  async execute(
    invocation: ToolInvocation,
    signal?: AbortSignal,
  ): Promise<RuntimeToolExecutionOutput> {
    if (invocation.toolName !== subAgentToolDefinition.name || invocation.operation !== 'run') {
      throw new Error('Unknown sub-agent operation');
    }
    const graph = stampedEpochs(invocation.arguments.graph, invocation.epochs);
    const outcomes = await this.coordinator.run(graph, signal);
    return { structured: { outcomes: fitAnswers(outcomes, this.resultBytes()) } };
  }
}
