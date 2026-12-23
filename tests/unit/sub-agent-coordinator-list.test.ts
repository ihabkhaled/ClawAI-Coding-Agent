import { describe, expect, it, vi } from 'vitest';

import { FileLeaseManager } from '../../src/services/file-lease-manager';
import { SubAgentCoordinatorService } from '../../src/services/sub-agent-coordinator-service';
import {
  subAgentEpochs as epochs,
  subAgentTask as task,
  successfulOutcome,
} from '../helpers/sub-agent';

import type { SubAgentTask } from '../../src/core/multi-agent-dag';

describe('SubAgentCoordinatorService listing', () => {
  it('lists the tasks of the graph in progress and nothing once it is done', async () => {
    let release = (): void => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const coordinator = new SubAgentCoordinatorService(
      {
        execute: async (current: SubAgentTask) => {
          if (current.taskId === 'lane-b') await gate;
          return successfulOutcome(current.taskId);
        },
      },
      new FileLeaseManager(),
      () => epochs,
      { status: () => undefined, outcome: () => undefined },
    );
    const heard = vi.fn();
    const leave = coordinator.subscribe(heard);
    expect(coordinator.list()).toEqual([]);

    const run = coordinator.run({
      graphId: 'graph-listed-tasks',
      parentRunId: 'runtime-parent-0001',
      maxConcurrency: 1,
      tasks: [
        task('lane-a', [], ['src/a.ts'], 'implementer'),
        task('lane-b', ['lane-a'], ['src/b.ts'], 'implementer'),
      ],
    });
    await vi.waitFor(() => {
      expect(coordinator.list()).toEqual([
        { taskId: 'lane-a', goal: 'Complete lane-a', status: 'succeeded', tokens: 1 },
        { taskId: 'lane-b', goal: 'Complete lane-b', status: 'running', tokens: undefined },
      ]);
    });
    release();
    await run;

    expect(coordinator.list()).toEqual([]);
    expect(heard).toHaveBeenCalled();
    leave();
  });

  it('still lists a task that is winding down after its graph was cancelled', async () => {
    let release = (): void => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const coordinator = new SubAgentCoordinatorService(
      {
        execute: async (current: SubAgentTask) => {
          await gate;
          return successfulOutcome(current.taskId);
        },
      },
      new FileLeaseManager(),
      () => epochs,
      { status: () => undefined, outcome: () => undefined },
    );
    const controller = new AbortController();
    const run = coordinator.run(
      {
        graphId: 'graph-winding-down',
        parentRunId: 'runtime-parent-0001',
        maxConcurrency: 1,
        tasks: [task('lane-a', [], ['src/a.ts'], 'implementer')],
      },
      controller.signal,
    );
    const ended = expect(run).rejects.toThrow('stop');
    await vi.waitFor(() => {
      expect(coordinator.list()[0]?.status).toBe('running');
    });
    controller.abort(new Error('stop'));
    await ended;

    expect(coordinator.list()).toHaveLength(1);
    release();
    await vi.waitFor(() => {
      expect(coordinator.list()).toEqual([]);
    });
  });
});
