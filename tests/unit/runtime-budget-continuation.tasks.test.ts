import { describe, expect, it, vi } from 'vitest';

import { summarizeTasks } from '../../src/core/agent-tasks';
import { continueOnBudget } from '../../src/services/runtime-budget-continuation';

import type { AgentTask, AgentTaskStatus } from '../../src/core/agent-tasks';
import type { RuntimeEvent } from '../../src/core/runtime/runtime-protocol.schemas';
import type { RuntimeStudioInput } from '../../src/services/runtime-studio.types';

const event = (type: string, payload: object): RuntimeEvent =>
  ({ type, payload }) as unknown as RuntimeEvent;
const step = event('tool.completed', { status: 'succeeded' });
const finished = event('run.completed', { status: 'completed' });

const task = (title: string, status: AgentTaskStatus): AgentTask => ({
  id: title,
  title,
  status,
});

/** A run that writes the next task list and always ends as completed. */
async function drive(options: {
  writes: readonly (readonly AgentTask[] | undefined)[];
  initial?: readonly AgentTask[];
  autoContinueMax?: number;
}): Promise<{ runs: number; prompts: string[] }> {
  const prompts: string[] = [];
  const input = {
    prompt: 'the task',
    requestId: 'r1',
    threadId: 't1',
    signal: new AbortController().signal,
    onEvent: () => undefined,
  } as unknown as RuntimeStudioInput;
  let tasks: readonly AgentTask[] = options.initial ?? [];
  let index = 0;
  const run = vi.fn(async ({ input: now }: { input: RuntimeStudioInput }) => {
    prompts.push(now.prompt);
    const next = options.writes[index];
    if (next !== undefined) tasks = next;
    index += 1;
    now.onEvent(step);
    now.onEvent(finished);
    await Promise.resolve();
  });
  const max = options.autoContinueMax;
  const dependencies = {
    input,
    tasks: () => summarizeTasks(tasks),
    ...(max === undefined ? {} : { autoContinueMax: () => max }),
  };
  await continueOnBudget(dependencies, run);
  return { runs: run.mock.calls.length, prompts };
}

describe('the agent carries on while its task list has unfinished tasks', () => {
  const open = [task('write the tests', 'pending')];

  it('continues after run.completed with a task still pending', async () => {
    const result = await drive({
      writes: [open, [task('write the tests', 'done')]],
    });
    expect(result.runs).toBe(2);
    expect(result.prompts[1]).toContain('These tasks are still open');
  });

  it('stops when the task is done', async () => {
    const result = await drive({ writes: [[task('write the tests', 'done')]] });
    expect(result.runs).toBe(1);
  });

  it('stops at autoContinueMax 2, giving 3 runs', async () => {
    const result = await drive({ writes: [open, open, open, open], autoContinueMax: 2 });
    expect(result.runs).toBe(3);
  });

  it('autoContinueMax 0 gives 1 run', async () => {
    const result = await drive({ writes: [open, open], autoContinueMax: 0 });
    expect(result.runs).toBe(1);
  });

  it('does not continue for a task list that existed before the request', async () => {
    const result = await drive({ writes: [], initial: [task('earlier work', 'pending')] });
    expect(result.runs).toBe(1);
  });
});
