import { describe, expect, it, vi } from 'vitest';

import { planTextRevision } from '../../src/core/plan-comment';
import { normalizeSpecText } from '../../src/core/spec-document';
import { SpecService } from '../../src/services/spec-service';

import type { SpecRecord, SpecStep, SpecTexts } from '../../src/core/spec-document.types';
import type { GoalCheckResult, GoalTurnOutcome } from '../../src/services/goal-mode-runner.types';
import type {
  SpecDraftAnswer,
  SpecKey,
  SpecServicePorts,
} from '../../src/services/spec-service.types';

const KEY: SpecKey = { folderKey: 'folder', name: 'dark-mode' };
const LIVE = new AbortController().signal;

const ANSWERS: Readonly<Record<SpecStep, string>> = {
  requirements: '# Reqs\n\n1. WHEN a THE SYSTEM SHALL b',
  design: '# Design\n\nuse X',
  tasks: '# Tasks\n\n- [x] 1. First\n  - Check: `npm test`\n- [ ] 2. Second\n  - Check: looks fine',
};

interface Options {
  readonly mode?: 'plan' | 'edit';
  readonly check?: GoalCheckResult;
  readonly run?: GoalTurnOutcome;
  readonly answer?: SpecDraftAnswer | undefined;
  readonly tasksAnswer?: SpecDraftAnswer;
  readonly accept?: boolean;
  readonly confirm?: boolean;
}

function setup(options: Options = {}) {
  const disk: Record<SpecStep, string | undefined> = {
    requirements: undefined,
    design: undefined,
    tasks: undefined,
  };
  let record: SpecRecord = {};
  const prompts: string[] = [];
  const ports: SpecServicePorts = {
    files: {
      folderKey: () => KEY.folderKey,
      names: () => Promise.resolve(Object.values(disk).some(Boolean) ? [KEY.name] : []),
      read: (): Promise<SpecTexts> => Promise.resolve({ ...disk }),
      save: () => Promise.resolve(),
      write: (_key, step, text) => {
        if (options.accept === false) return Promise.resolve(undefined);
        disk[step] = normalizeSpecText(text);
        return Promise.resolve(text);
      },
    },
    approvals: {
      read: () => record,
      write: (_key, next) => {
        record = next;
        return Promise.resolve();
      },
    },
    agent: {
      draft: (_key, prompt) => {
        prompts.push(prompt);
        const step =
          /specification: (requirements|design|tasks)\.md/u.exec(prompt)?.[1] ?? 'requirements';
        const forced = step === 'tasks' ? options.tasksAnswer : undefined;
        if (forced !== undefined) return Promise.resolve(forced);
        return Promise.resolve(
          'answer' in options && options.answer === undefined
            ? { kind: 'no-answer' as const }
            : (options.answer ?? { kind: 'answered' as const, text: ANSWERS[step as SpecStep] }),
        );
      },
      work: (_key, prompt) => {
        prompts.push(prompt);
        return Promise.resolve(options.run ?? 'completed');
      },
      check: () => Promise.resolve(options.check ?? { kind: 'passed' }),
      canChangeFiles: () => options.mode !== 'plan',
    },
    confirm: () => Promise.resolve(options.confirm ?? true),
    summary: () => 'summary',
    boundary: () => 'bound',
    today: () => '2026-12-23',
    changed: vi.fn(),
  };
  const service = new SpecService(ports);
  const approveNow = async (step: SpecStep) => {
    const revision = await service.revision(KEY, step);
    return service.approve(KEY, step, revision ?? 'none');
  };
  return { service, disk, prompts, approveNow, record: () => record, ports };
}

async function approvedSpec(options: Options = {}) {
  const spec = setup(options);
  await spec.service.create('Dark mode', { kind: 'idea', text: 'dark mode' }, LIVE);
  await spec.approveNow('requirements');
  await spec.service.draft(KEY, 'design', {}, LIVE);
  await spec.approveNow('design');
  await spec.service.draft(KEY, 'tasks', {}, LIVE);
  await spec.approveNow('tasks');
  return spec;
}

describe('writing the files', () => {
  it('writes requirements from a short idea and leaves them to be approved', async () => {
    const { service, disk, prompts, record } = setup();
    const outcome = await service.create('dark mode', { kind: 'idea', text: 'dark mode' }, LIVE);
    expect(outcome.code).toBe('written');
    expect(outcome.key?.name).toBe('dark-mode');
    expect(disk.requirements).toContain('# Reqs');
    expect(prompts[0]).toContain('dark mode');
    expect(record().requirements?.approved).toBeUndefined();
  });

  it('refuses design before requirements are approved', async () => {
    const { service } = setup();
    await service.create('x', { kind: 'idea', text: 'x' }, LIVE);
    const outcome = await service.draft({ ...KEY, name: 'x' }, 'design', {}, LIVE);
    expect(outcome.code).toBe('approval-earlier-step');
  });

  it('reports a model answer with no file, and a file the user did not save', async () => {
    const answered = setup({ answer: { kind: 'answered', text: 'What do you mean?' } });
    expect((await answered.service.create('x', { kind: 'idea', text: 'x' }, LIVE)).code).toBe(
      'answer-no-document',
    );
    const refused = setup({ accept: false });
    expect((await refused.service.create('x', { kind: 'idea', text: 'x' }, LIVE)).code).toBe(
      'not-written',
    );
  });

  it('refuses a task list without tasks', async () => {
    const spec = setup({ tasksAnswer: { kind: 'answered', text: '# Tasks\n\nnothing to do' } });
    await spec.service.create('Dark mode', { kind: 'idea', text: 'd' }, LIVE);
    await spec.approveNow('requirements');
    await spec.service.draft(KEY, 'design', {}, LIVE);
    await spec.approveNow('design');
    expect((await spec.service.draft(KEY, 'tasks', {}, LIVE)).code).toBe('answer-no-tasks');
    expect(spec.disk.tasks).toBeUndefined();
  });

  it('runs one step at a time', async () => {
    const { service } = setup();
    const first = service.create('x', { kind: 'idea', text: 'x' }, LIVE);
    const second = await service.create('y', { kind: 'idea', text: 'y' }, LIVE);
    expect(second.code).toBe('busy');
    await first;
  });
});

describe('approval', () => {
  it('approves the exact text and refuses a revision that has moved on', async () => {
    const { service, disk } = setup();
    await service.create('Dark mode', { kind: 'idea', text: 'd' }, LIVE);
    const stale = await service.revision(KEY, 'requirements');
    disk.requirements = '# Reqs\n\nedited by hand';
    const outcome = await service.approve(KEY, 'requirements', stale ?? '');
    expect(outcome.code).toBe('approval-stale');
  });

  it('marks design out of date when a requirement is changed after approval', async () => {
    const spec = await approvedSpec();
    spec.disk.requirements = '# Reqs\n\nchanged';
    const overview = await spec.service.look(KEY);
    expect(overview.states.requirements).toBe('draft');
    expect(overview.states.design).toBe('outdated');
    expect(overview.states.tasks).toBe('outdated');
  });
});

describe('running tasks', () => {
  it('writes the task list with every box empty, whatever the model ticked', async () => {
    const spec = await approvedSpec();
    expect(spec.disk.tasks).toContain('- [ ] 1. First');
    expect(spec.disk.tasks).not.toContain('[x]');
  });

  it('ticks a task when its command passed, and keeps the file approved', async () => {
    const spec = await approvedSpec();
    const outcome = await spec.service.runTask(KEY, undefined, LIVE);
    expect(outcome.code).toBe('ticked');
    expect(spec.disk.tasks).toContain('- [x] 1. First');
    expect(spec.disk.tasks).toContain('check passed: `npm test` (2026-12-23)');
    const { states, tasks } = await spec.service.look(KEY);
    expect(states.tasks).toBe('approved');
    expect(tasks.filter(({ done }) => done)).toHaveLength(1);
    expect(spec.prompts.at(-1)).toContain('Do one task');
  });

  it('leaves the task open when the check fails and remembers why', async () => {
    const spec = await approvedSpec({ check: { kind: 'failed', detail: 'exit 1' } });
    const outcome = await spec.service.runTask(KEY, undefined, LIVE);
    expect(outcome.code).toBe('check-failed');
    expect(outcome.detail).toBe('exit 1');
    expect(spec.disk.tasks).not.toContain('[x]');
    await spec.service.runTask(KEY, undefined, LIVE);
    expect(spec.prompts.at(-1)).toContain('exit 1');
  });

  it('leaves the task open when the check is refused', async () => {
    const spec = await approvedSpec({ check: { kind: 'refused' } });
    expect((await spec.service.runTask(KEY, 1, LIVE)).code).toBe('check-refused');
  });

  it('asks the person for a check no command can run', async () => {
    const spec = await approvedSpec();
    await spec.service.runTask(KEY, 1, LIVE);
    const outcome = await spec.service.runTask(KEY, 2, LIVE);
    expect(outcome.code).toBe('ticked');
    expect(spec.disk.tasks).toContain('confirmed by a person');
  });

  it('does not tick a person check the person did not confirm', async () => {
    const spec = await approvedSpec({ confirm: false });
    await spec.service.runTask(KEY, 1, LIVE);
    expect((await spec.service.runTask(KEY, 2, LIVE)).code).toBe('not-confirmed');
  });

  it('runs all open tasks in order and stops at the first that is not ticked', async () => {
    const spec = await approvedSpec();
    expect((await spec.service.runAll(KEY, LIVE)).code).toBe('all-done');
    const failing = await approvedSpec({ confirm: false });
    expect((await failing.service.runAll(KEY, LIVE)).code).toBe('not-confirmed');
  });

  it('refuses to run before the task list is approved', async () => {
    const spec = setup();
    await spec.service.create('Dark mode', { kind: 'idea', text: 'd' }, LIVE);
    const outcome = await spec.service.runTask(KEY, undefined, LIVE);
    expect(outcome.code).toBe('not-approved');
  });

  it('does not run in Plan mode', async () => {
    const spec = await approvedSpec({ mode: 'plan' });
    expect((await spec.service.runTask(KEY, undefined, LIVE)).code).toBe('plan-mode');
  });

  it('reports an ended or failed run without ticking', async () => {
    const spec = await approvedSpec({ run: 'failed' });
    expect((await spec.service.runTask(KEY, undefined, LIVE)).code).toBe('run-failed');
    expect(spec.disk.tasks).not.toContain('[x]');
  });

  it('does not tick when a spec file was changed during the run', async () => {
    const spec = await approvedSpec();
    const work = spec.ports.agent.work;
    vi.spyOn(spec.ports.agent, 'work').mockImplementation(async (...args) => {
      spec.disk.design = '# Design\n\nsneaky';
      return work(...args);
    });
    expect((await spec.service.runTask(KEY, 1, LIVE)).code).toBe('changed-meanwhile');
  });

  it('asks again when the user edited the tick while accepting it', async () => {
    const spec = await approvedSpec();
    vi.spyOn(spec.ports.files, 'write').mockResolvedValue('# Tasks\n\n- [ ] changed');
    expect((await spec.service.runTask(KEY, 1, LIVE)).code).toBe('tick-edited');
  });

  it('says which task is missing or already done', async () => {
    const spec = await approvedSpec();
    expect((await spec.service.runTask(KEY, 9, LIVE)).code).toBe('no-such-task');
    await spec.service.runTask(KEY, 1, LIVE);
    expect((await spec.service.runTask(KEY, 1, LIVE)).code).toBe('already-done');
  });

  it('records a confirmation by hand, saying that no check passed', async () => {
    const spec = await approvedSpec();
    expect((await spec.service.confirmTask(KEY, 1, LIVE)).code).toBe('ticked');
    expect(spec.disk.tasks).toContain('confirmed by a person, without a passing check');
  });

  it('turns a stopped run into a stopped outcome', async () => {
    const spec = await approvedSpec();
    const controller = new AbortController();
    vi.spyOn(spec.ports.agent, 'work').mockImplementation(() => {
      controller.abort();
      return Promise.resolve('completed');
    });
    expect((await spec.service.runTask(KEY, 1, controller.signal)).code).toBe('stopped');
  });
});

describe('what the state holds', () => {
  it('keeps approvals out of the files', async () => {
    const spec = await approvedSpec();
    const record = spec.record();
    expect(record.requirements?.approved).toBe(planTextRevision(spec.disk.requirements ?? ''));
    expect(spec.disk.requirements).not.toContain('approved');
  });
});
