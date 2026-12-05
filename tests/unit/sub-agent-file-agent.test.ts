import { describe, expect, it, vi } from 'vitest';

import { RuntimeSubAgentExecutor } from '../../src/services/runtime-sub-agent-executor';
import { subAgentTask } from '../helpers/sub-agent';

import type { BackendClient } from '../../src/backend/backend-client';
import type { FileAgentCatalog } from '../../src/core/file-agent.types';
import type { RuntimeSubAgentDependencies } from '../../src/services/runtime-sub-agent-executor';

function run(catalog: FileAgentCatalog) {
  const createThread = vi.fn(async () => ({ id: 'thread:never' }));
  const executor = new RuntimeSubAgentExecutor({
    backend: () => ({ createThread }) as unknown as BackendClient,
    fileAgents: async () => catalog,
    definitions: () => [],
    mailbox: {
      read: () => ({ addresses: [], messages: [], sequence: 0 }),
      write: () => undefined,
    },
  } as unknown as RuntimeSubAgentDependencies);
  const task = { ...subAgentTask('t1', [], [], 'implementer'), definitionName: 'reviewer' };
  return {
    createThread,
    outcome: executor.execute(task, () => [], new AbortController().signal),
  };
}

describe('file-defined sub-agents in the executor', () => {
  it('blocks a task whose agent file is broken, before any thread', async () => {
    const { outcome, createThread } = run({
      unreadable: false,
      agents: [],
      problems: [{ name: 'reviewer', code: 'header' }],
    });
    await expect(outcome).resolves.toMatchObject({
      status: 'blocked',
      blocker: 'The project agent file for this task cannot be used',
    });
    expect(createThread).not.toHaveBeenCalled();
  });

  it('never gives a file agent a tool the task did not have', async () => {
    const { outcome, createThread } = run({
      unreadable: false,
      problems: [],
      agents: [
        { name: 'reviewer', description: 'd', instructions: 'i', tools: ['workspace.shell'] },
      ],
    });
    await expect(outcome).resolves.toMatchObject({
      status: 'blocked',
      blocker: 'No admitted tools match the task',
    });
    expect(createThread).not.toHaveBeenCalled();
  });
});
