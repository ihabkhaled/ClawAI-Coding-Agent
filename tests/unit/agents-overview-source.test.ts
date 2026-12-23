import { describe, expect, it, vi } from 'vitest';

import { createRuntimeSnapshot } from '../../src/core/runtime/runtime-event-reducer';
import { AgentsOverviewSource } from '../../src/services/agents-overview-source';

import type { ExtensionSnapshot } from '../../src/core/extension-state';
import type { GenerationQueueSnapshot } from '../../src/core/generation-queue';
import type { AgentsOverviewSources } from '../../src/services/agents-overview-source.types';

const EMPTY_QUEUE: GenerationQueueSnapshot = { active: [], capacity: 2, pending: [] };

const request = (id: string, kind: 'agent' | 'chat' = 'agent') => ({
  concurrencyKey: id,
  id,
  kind,
  modelLabel: 'AUTO',
  prompt: `Prompt ${id}`,
  startedAt: 10,
});

const approval = { id: 'a1', kind: 'command' as const, title: 'Run npm test', message: 'Allow?' };

function runtimeWith(runs: Record<string, 'running' | 'completed'>): ExtensionSnapshot['runtime'] {
  return {
    ...createRuntimeSnapshot(),
    runs: Object.fromEntries(
      Object.entries(runs).map(([runId, status]) => [runId, { runId, status }]),
    ),
  } as unknown as ExtensionSnapshot['runtime'];
}

function changeable<T>(initial: T) {
  const listeners = new Set<() => void>();
  let value = initial;
  return {
    list: () => value,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    set: (next: T) => {
      value = next;
      for (const listener of listeners) listener();
    },
    listeners,
  };
}

function setup() {
  const state = changeable({
    agentRuns: {},
    approvalRequest: undefined,
    questionRequest: undefined,
    generationQueue: EMPTY_QUEUE,
    runtime: createRuntimeSnapshot(),
  } as unknown as ExtensionSnapshot);
  const subAgents = changeable<ReturnType<AgentsOverviewSources['subAgents']['list']>>([]);
  const processes = changeable<ReturnType<AgentsOverviewSources['processes']['list']>>([]);
  const schedules = changeable<ReturnType<AgentsOverviewSources['schedules']['list']>>([]);
  const source = new AgentsOverviewSource({
    state: {
      get snapshot() {
        return state.list();
      },
      subscribe: state.subscribe,
    } as unknown as AgentsOverviewSources['state'],
    subAgents: subAgents,
    processes: processes,
    schedules: schedules,
    resumedRunLabel: 'Resumed',
  });
  const patch = (change: Partial<ExtensionSnapshot>): void => {
    state.set({ ...state.list(), ...change });
  };
  const ids = () => source.rows().map((row) => row.id);
  return { source, patch, ids, state, subAgents, processes, schedules };
}

const processEntry = (sessionId: string, lifecycle: 'exited' | 'paused' | 'running') => ({
  receipt: {
    sessionId,
    ownerId: 'owner',
    runId: 'runtime-0001',
    targetId: 'target:workspace',
    pid: 7,
    executableHash: 'sha256:0',
    startedAt: '2026-12-23T10:00:00.000Z',
  },
  title: 'dev server',
  lifecycle,
});

describe('AgentsOverviewSource', () => {
  it('starts empty and hears each of the four sources', () => {
    const { source, patch, ids, subAgents, processes, schedules } = setup();
    const heard = vi.fn();
    source.subscribe(heard);
    expect(source.rows()).toEqual([]);

    patch({ generationQueue: { ...EMPTY_QUEUE, active: [request('r1')] } });
    subAgents.set([{ taskId: 't1', goal: 'Write tests', status: 'running', tokens: undefined }]);
    processes.set([processEntry('process:1', 'running')]);
    schedules.set([
      {
        id: 's1',
        label: 'Nightly',
        prompt: 'audit',
        schedule: { kind: 'once' },
        nextRunAt: 5,
        createdAt: 1,
        runs: 0,
        maxRuns: 1,
      },
    ]);

    expect(ids()).toEqual([
      'chat:request:r1',
      'sub-agent:t1',
      'background-process:process:1',
      'scheduled-run:s1',
    ]);
    expect(heard).toHaveBeenCalledTimes(4);
  });

  it('counts one approval once, however many runs are active', () => {
    const { source, patch } = setup();
    patch({
      approvalRequest: approval,
      generationQueue: {
        ...EMPTY_QUEUE,
        active: [request('r1'), request('r2')],
        pending: [request('r3')],
      },
    });

    expect(source.count()).toBe(1);
    expect(source.rows()[0]).toMatchObject({
      id: 'chat:approval:a1',
      title: 'Run npm test',
      actions: ['open', 'approve'],
    });
    expect(source.rows().map((row) => row.state)).toEqual([
      'awaiting-approval',
      'running',
      'running',
      'queued',
    ]);
  });

  it('lists a question once, as a question, though it also fills the approval slot', () => {
    const { source, patch } = setup();
    patch({
      approvalRequest: approval,
      questionRequest: {
        id: 'a1',
        question: 'Which database?',
      } as unknown as NonNullable<ExtensionSnapshot['questionRequest']>,
    });

    expect(source.count()).toBe(1);
    expect(source.rows()).toHaveLength(1);
    expect(source.rows()[0]).toMatchObject({ state: 'awaiting-answer', actions: ['open'] });
  });

  it('stays quiet when an event changes nothing a row shows', () => {
    const { source, patch } = setup();
    patch({ generationQueue: { ...EMPTY_QUEUE, active: [request('r1')] } });
    const heard = vi.fn();
    source.subscribe(heard);
    patch({ busy: true });
    expect(heard).not.toHaveBeenCalled();
  });

  it('drops a process that exited and keeps a paused one', () => {
    const { ids, processes } = setup();
    processes.set([processEntry('process:1', 'exited'), processEntry('process:2', 'paused')]);
    expect(ids()).toEqual(['background-process:process:2']);
  });

  it('shows a failed run the queue already let go, and not a finished one', () => {
    const { source, patch } = setup();
    patch({
      agentRuns: {
        bad: { phase: 'failed', files: [], summary: 'No credit' },
        good: { phase: 'verified', files: [] },
      },
    });
    expect(source.rows()).toHaveLength(1);
    expect(source.rows()[0]).toMatchObject({ title: 'No credit', actions: ['open'] });
  });

  it('lists a run resumed after a restart, which is in no queue', () => {
    const { source, patch } = setup();
    patch({ runtime: runtimeWith({ 'runtime-9': 'running' }) });
    expect(source.rows()[0]).toMatchObject({
      id: 'chat:run:runtime-9',
      title: 'Resumed',
      actions: ['open', 'stop'],
    });

    patch({ runtime: runtimeWith({ 'runtime-9': 'completed' }) });
    expect(source.rows()).toEqual([]);
  });

  it('never lists a queued request a second time as a run, even after it settles', () => {
    const { ids, patch } = setup();
    patch({ generationQueue: { ...EMPTY_QUEUE, active: [request('r1')] } });
    patch({ runtime: runtimeWith({ 'runtime-1': 'running' }) });
    expect(ids()).toEqual(['chat:request:r1']);

    patch({ generationQueue: EMPTY_QUEUE });
    expect(ids()).toEqual([]);
  });

  it('still lists a resumed run while an unrelated chat answer is streaming', () => {
    const { ids, patch } = setup();
    patch({ generationQueue: { ...EMPTY_QUEUE, active: [request('c1', 'chat')] } });
    patch({ runtime: runtimeWith({ 'runtime-9': 'running' }) });
    expect(ids()).toEqual(['chat:request:c1', 'chat:run:runtime-9']);
  });

  it('forgets a stopped resumed run whose last event never came', () => {
    const { source, patch } = setup();
    patch({ runtime: runtimeWith({ 'runtime-9': 'running' }) });
    source.forgetResumedRun('runtime-9');
    expect(source.rows()).toEqual([]);
  });

  it('leaves all four sources on dispose', () => {
    const { source, state, subAgents, processes, schedules } = setup();
    source.dispose();
    for (const { listeners } of [state, subAgents, processes, schedules]) {
      expect(listeners.size).toBe(0);
    }
  });
});
