import { applyFileAgent, fileAgentPreset, resolveFileAgent } from '../core/file-agent';
import { resolveSubAgentDefinition } from '../core/sub-agent-definitions';

import type { SubAgentTask } from '../core/multi-agent-dag';
import type { SubAgentChoice, SubAgentSources } from './sub-agent-file-choice.types';

/**
 * The task and prompt preset a sub-agent runs with. A project agent file comes
 * first and can only narrow the task; otherwise the named preset applies.
 * Undefined means a file was meant and cannot be honoured, so nothing may run.
 */
export async function chooseSubAgent(
  sources: SubAgentSources,
  requested: SubAgentTask,
): Promise<SubAgentChoice | undefined> {
  const found = resolveFileAgent(await sources.fileAgents(), requested.definitionName);
  if (found.kind === 'refused') return undefined;
  if (found.kind === 'agent') {
    return {
      task: applyFileAgent(requested, found.agent).task,
      preset: fileAgentPreset(found.agent),
    };
  }
  return {
    task: requested,
    preset: resolveSubAgentDefinition(await sources.subAgentPresets(), requested.definitionName),
  };
}
