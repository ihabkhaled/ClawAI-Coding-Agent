import { describe, expect, it } from 'vitest';

import { normalizeAgentTasks } from '../../src/core/agent-task-normalize';

function normalized(input: unknown): Record<string, unknown>[] {
  return normalizeAgentTasks(input) as Record<string, unknown>[];
}

describe('normalizeAgentTasks', () => {
  it('repairs a status written the way it reads in prose', () => {
    expect(normalized([{ id: 'a', title: 'A', status: 'in progress' }])).toEqual([
      { id: 'a', title: 'A', status: 'in-progress' },
    ]);
    expect(normalized([{ id: 'b', title: 'B', status: 'doing' }])).toEqual([
      { id: 'b', title: 'B', status: 'in-progress' },
    ]);
    expect(normalized([{ id: 'c', title: 'C', status: 'completed' }])[0]?.status).toBe('done');
    expect(normalized([{ id: 'd', title: 'D', status: 'complete' }])[0]?.status).toBe('done');
    expect(normalized([{ id: 'e', title: 'E', status: 'todo' }])[0]?.status).toBe('pending');
  });

  it('turns a bare string task into a pending task', () => {
    expect(normalized(['read the docs'])).toEqual([
      { id: 't1', title: 'read the docs', status: 'pending' },
    ]);
  });

  it('gives a task with no usable id its position', () => {
    const output = normalized([
      { title: 'A', status: 'pending' },
      { id: '   ', title: 'B', status: 'done' },
    ]);
    expect(output.map((task) => task.id)).toEqual(['t1', 't2']);
  });

  it('keeps only id, title, status and a non-empty note', () => {
    const output = normalized([
      { id: 'a', title: 'A', status: 'pending', note: '   ', owner: 'someone', priority: 3 },
    ]);
    expect(output).toEqual([{ id: 'a', title: 'A', status: 'pending' }]);
  });

  it('moves a second task in progress back to pending', () => {
    const output = normalized([
      { id: 'a', title: 'A', status: 'in-progress' },
      { id: 'b', title: 'B', status: 'in progress' },
      { id: 'c', title: 'C', status: 'in-progress' },
    ]);
    expect(output.map((task) => task.status)).toEqual(['in-progress', 'pending', 'pending']);
  });

  it('cuts a title longer than 200 characters', () => {
    const output = normalized([{ id: 'a', title: 'x'.repeat(250), status: 'pending' }]);
    expect(String(output[0]?.title)).toHaveLength(200);
  });

  it('passes input that is not an array straight through', () => {
    expect(normalizeAgentTasks({ tasks: [] })).toEqual({ tasks: [] });
    expect(normalizeAgentTasks('nope')).toBe('nope');
  });
});
