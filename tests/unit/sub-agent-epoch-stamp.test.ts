import { describe, expect, it, vi } from 'vitest';

import { SubAgentToolExecutor } from '../../src/infrastructure/sub-agent-tool-executor';
import { FileLeaseManager } from '../../src/services/file-lease-manager';
import { SubAgentCoordinatorService } from '../../src/services/sub-agent-coordinator-service';
import {
  subAgentEpochs,
  subAgentInvocation,
  subAgentTask,
  successfulOutcome,
} from '../helpers/sub-agent';

import type { SubAgentTask } from '../../src/core/multi-agent-dag';
import type { RuntimeJsonObject } from '../../src/core/runtime/runtime-tool-contracts';

const guessed = { account: 7, workspace: 7, target: 7, policy: 7 };

function delegation(epochs: unknown) {
  return subAgentInvocation('runtime.agents', 'run', {
    graph: {
      graphId: 'graph-model-written',
      parentRunId: 'runtime-parent-0001',
      maxConcurrency: 1,
      tasks: [{ ...subAgentTask('lane-a', [], [], 'explorer'), epochs }],
    },
  } as unknown as RuntimeJsonObject);
}

function lane(current: () => SubAgentTask['epochs']) {
  const execute = vi.fn(async (task: SubAgentTask) => successfulOutcome(task.taskId));
  const coordinator = new SubAgentCoordinatorService({ execute }, new FileLeaseManager(), current, {
    status: () => undefined,
    outcome: () => undefined,
  });
  return { execute, tool: new SubAgentToolExecutor(coordinator) };
}

describe('a graph the model wrote', () => {
  it.each([
    ['guessed', guessed],
    ['left out', undefined],
  ])('runs on the identity of its run when the numbers are %s', async (_name, written) => {
    const { execute, tool } = lane(() => subAgentEpochs);

    const output = await tool.execute(delegation(written));

    expect(output.structured).toMatchObject({ outcomes: [{ status: 'succeeded' }] });
    expect(execute.mock.calls[0]?.[0].epochs).toEqual(subAgentEpochs);
  });

  it('is still blocked when the identity changed, even if the model guesses the new one', async () => {
    const { execute, tool } = lane(() => guessed);

    const output = await tool.execute(delegation(guessed));

    expect(output.structured).toMatchObject({
      outcomes: [{ status: 'blocked', blocker: 'Runtime identity changed after task admission' }],
    });
    expect(execute).not.toHaveBeenCalled();
  });

  it('leaves a graph of the wrong shape to the schema', async () => {
    const { tool } = lane(() => subAgentEpochs);

    for (const graph of [null, 'graph', { tasks: 'none' }, { tasks: [null] }]) {
      await expect(
        tool.execute(subAgentInvocation('runtime.agents', 'run', { graph })),
      ).rejects.toThrow();
    }
  });
});
