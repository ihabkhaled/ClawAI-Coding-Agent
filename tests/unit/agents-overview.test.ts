import { describe, expect, it } from 'vitest';

import { agentsOverviewRows } from '../../src/core/agents-overview';

import type { AgentOverviewInput } from '../../src/core/agents-overview.types';

const NOW = 1_700_000_000_000;

function input(patch: Partial<AgentOverviewInput> = {}): AgentOverviewInput {
  return {
    chats: [],
    subAgents: [],
    backgroundProcesses: [],
    scheduledRuns: [],
    ...patch,
  };
}

describe('agentsOverviewRows', () => {
  it('is empty when nothing is running', () => {
    expect(agentsOverviewRows(input())).toEqual([]);
  });

  it('lists a chat, a sub-agent, a background process and a scheduled run together', () => {
    const rows = agentsOverviewRows(
      input({
        chats: [{ sessionId: 's1', subject: 'Fix the build', activity: 'idle', updatedAt: NOW }],
        subAgents: [
          { taskId: 't1', goal: 'Write tests', status: 'running', tokens: 500, updatedAt: NOW },
        ],
        backgroundProcesses: [
          { sessionId: 'p1', targetId: 'npm run dev', lifecycle: 'running', startedAt: NOW },
        ],
        scheduledRuns: [{ id: 'r1', label: 'Nightly audit', nextRunAt: NOW, runs: 0, maxRuns: 5 }],
      }),
    );

    expect(rows.map((row) => row.kind)).toEqual([
      'chat',
      'sub-agent',
      'background-process',
      'scheduled-run',
    ]);
    expect(rows.map((row) => row.id)).toEqual([
      'chat:s1',
      'sub-agent:t1',
      'background-process:p1',
      'scheduled-run:r1',
    ]);
  });

  it('marks a chat waiting for approval, and offers to approve and stop it', () => {
    const rows = agentsOverviewRows(
      input({
        chats: [
          {
            sessionId: 's1',
            subject: 'Deploy the release',
            activity: 'awaiting-approval',
            updatedAt: NOW,
          },
        ],
      }),
    );

    expect(rows).toEqual([
      {
        id: 'chat:s1',
        kind: 'chat',
        title: 'Deploy the release',
        state: 'awaiting-approval',
        costTokens: undefined,
        waitingOnUser: true,
        actions: ['open', 'approve', 'stop'],
        updatedAt: NOW,
      },
    ]);
  });

  it('puts what waits on the user ahead of everything else, regardless of kind', () => {
    const rows = agentsOverviewRows(
      input({
        chats: [{ sessionId: 's1', subject: 'Idle chat', activity: 'idle', updatedAt: NOW }],
        scheduledRuns: [
          { id: 'r1', label: 'Nightly audit', nextRunAt: NOW - 1, runs: 0, maxRuns: 5 },
        ],
        subAgents: [
          { taskId: 't1', goal: 'Blocked task', status: 'blocked', tokens: 0, updatedAt: NOW - 2 },
        ],
        backgroundProcesses: [
          { sessionId: 'p1', targetId: 'npm run dev', lifecycle: 'running', startedAt: NOW - 3 },
        ],
      }),
    );

    expect(rows.every((row) => !row.waitingOnUser)).toBe(true);

    const withApproval = agentsOverviewRows(
      input({
        scheduledRuns: [
          { id: 'r1', label: 'Nightly audit', nextRunAt: NOW - 1, runs: 0, maxRuns: 5 },
        ],
        chats: [
          {
            sessionId: 's2',
            subject: 'Needs a decision',
            activity: 'awaiting-approval',
            updatedAt: NOW,
          },
        ],
      }),
    );

    expect(withApproval[0]?.waitingOnUser).toBe(true);
    expect(withApproval[0]?.kind).toBe('chat');
  });

  it('reports a sub-agent exhausted schedule as finished, with no stop action', () => {
    const rows = agentsOverviewRows(
      input({
        scheduledRuns: [
          { id: 'r1', label: 'One-shot cleanup', nextRunAt: NOW, runs: 1, maxRuns: 1 },
        ],
      }),
    );

    expect(rows).toEqual([
      {
        id: 'scheduled-run:r1',
        kind: 'scheduled-run',
        title: 'One-shot cleanup',
        state: 'exhausted',
        costTokens: undefined,
        waitingOnUser: false,
        actions: ['open'],
        updatedAt: NOW,
      },
    ]);
  });

  it('carries a sub-agent cost in tokens through to its row', () => {
    const rows = agentsOverviewRows(
      input({
        subAgents: [
          {
            taskId: 't1',
            goal: 'Review the diff',
            status: 'succeeded',
            tokens: 1234,
            updatedAt: NOW,
          },
        ],
      }),
    );

    expect(rows[0]?.costTokens).toBe(1234);
    expect(rows[0]?.actions).toEqual(['open']);
  });

  it('throws on two rows claiming the same id, instead of silently dropping one', () => {
    const duplicate = input({
      chats: [
        { sessionId: 'dup', subject: 'First', activity: 'idle', updatedAt: NOW },
        { sessionId: 'dup', subject: 'Second', activity: 'idle', updatedAt: NOW },
      ],
    });

    expect(() => agentsOverviewRows(duplicate)).toThrow(/Duplicate agents-overview row id/u);
  });
});
