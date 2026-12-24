import { afterEach, describe, expect, it, vi } from 'vitest';

import { cleanTeamFixtures, must, runTeam } from '../helpers/team-fixture';
import { ModelRefused, nap } from '../helpers/team-transport';

import type { HeadlessRunRequest } from '../../src/headless/headless-transport.types';
import type { CallOutcome, Script, ScriptApi } from '../helpers/team-transport';

afterEach(() => {
  vi.useRealTimers();
  cleanTeamFixtures();
});

const AGENT = 'agent.team';
const LEAD_MODEL = 'lead-model';

interface ChildView {
  name: string;
  state: string;
  outcome?: string;
  toolCalls: number;
  error?: string;
  modelRefused?: string;
}

/** The starts of one child, in order. */
function startsOf(starts: readonly HeadlessRunRequest[], name: string): HeadlessRunRequest[] {
  return starts.filter((start) => start.prompt.includes(`sub-agent "${name}"`));
}

/** A lead that spawns one child, waits for it and hands its view back. */
function leadOf(
  seen: { view?: ChildView | undefined },
  spawn: Record<string, unknown>,
  between?: (api: ScriptApi) => Promise<void>,
): Script {
  return async (api) => {
    must(await api.call(AGENT, 'spawn', { task: 't', tools: ['read', 'write'], ...spawn }));
    await between?.(api);
    const waited = must(await api.call(AGENT, 'wait', { timeoutMs: 60_000 }));
    seen.view = (waited.children as ChildView[])[0];
  };
}

const writeOnce = (api: ScriptApi): Promise<CallOutcome> =>
  api.call('workspace.file', 'create', { path: 'out/a.txt', content: 'x' });

describe('agent.team: a child whose model is refused', () => {
  it('runs once more on the lead model and says which model was refused', async () => {
    const seen: { view?: ChildView | undefined } = {};
    const run = await runTeam({
      config: { model: LEAD_MODEL },
      refuseModels: ['ghost-1'],
      lead: leadOf(seen, { name: 'ghost', model: 'ghost-1' }),
      children: {
        ghost: async (api) => {
          api.say('done on the lead model');
        },
      },
    });
    expect(run.result.outcome).toBe('completed');
    expect(startsOf(run.starts, 'ghost').map((start) => start.model)).toEqual([
      'ghost-1',
      LEAD_MODEL,
    ]);
    expect(seen.view).toMatchObject({
      name: 'ghost',
      state: 'completed',
      modelRefused: 'ghost-1',
    });
    expect(seen.view?.error).toBeUndefined();
  });

  it('keeps a model the backend exposes: one start, no modelRefused', async () => {
    const seen: { view?: ChildView | undefined } = {};
    const run = await runTeam({
      config: { model: LEAD_MODEL },
      refuseModels: ['ghost-1'],
      lead: leadOf(seen, { name: 'real', model: 'real-1' }),
      children: {
        real: async (api) => {
          api.say('fine');
        },
      },
    });
    expect(startsOf(run.starts, 'real').map((start) => start.model)).toEqual(['real-1']);
    expect(seen.view?.state).toBe('completed');
    expect(seen.view).not.toHaveProperty('modelRefused');
  });

  it('does not retry a child that names no model of its own', async () => {
    const seen: { view?: ChildView | undefined } = {};
    const run = await runTeam({
      config: { model: LEAD_MODEL },
      lead: leadOf(seen, { name: 'plain' }),
      children: {
        plain: async () => {
          throw new ModelRefused();
        },
      },
    });
    expect(startsOf(run.starts, 'plain').map((start) => start.model)).toEqual([LEAD_MODEL]);
    expect(seen.view?.state).toBe('failed');
    expect(seen.view).not.toHaveProperty('modelRefused');
  });

  it('does not retry once the first try made a tool call', async () => {
    const seen: { view?: ChildView | undefined } = {};
    const run = await runTeam({
      config: { model: LEAD_MODEL },
      lead: leadOf(seen, { name: 'late', model: 'ghost-1', writeScope: ['out/**'] }),
      children: {
        late: async (api) => {
          must(await writeOnce(api));
          throw new ModelRefused();
        },
      },
    });
    expect(startsOf(run.starts, 'late').map((start) => start.model)).toEqual(['ghost-1']);
    expect(seen.view).toMatchObject({ state: 'failed' });
    expect(seen.view?.error).toContain('MODEL_NOT_EXPOSED');
    expect(seen.view).not.toHaveProperty('modelRefused');
  });

  it('does not retry a child the lead cancelled', async () => {
    const seen: { view?: ChildView | undefined } = {};
    let running = false;
    const run = await runTeam({
      config: { model: LEAD_MODEL },
      lead: leadOf(seen, { name: 'stopped', model: 'ghost-1' }, async (api) => {
        while (!running) await nap(10, api.signal);
        await api.call(AGENT, 'cancel', { name: 'stopped' });
      }),
      children: {
        stopped: async (api) => {
          running = true;
          await nap(10_000, api.signal);
          throw new ModelRefused();
        },
      },
    });
    expect(startsOf(run.starts, 'stopped').map((start) => start.model)).toEqual(['ghost-1']);
    expect(seen.view?.state).toBe('cancelled');
    expect(seen.view).not.toHaveProperty('modelRefused');
  });

  it('tries the lead model once and no more when that is refused too', async () => {
    const seen: { view?: ChildView | undefined } = {};
    const run = await runTeam({
      config: { model: LEAD_MODEL },
      lead: leadOf(seen, { name: 'doomed', model: 'ghost-1' }),
      children: {
        doomed: async () => {
          throw new ModelRefused();
        },
      },
    });
    expect(startsOf(run.starts, 'doomed').map((start) => start.model)).toEqual([
      'ghost-1',
      LEAD_MODEL,
    ]);
    expect(seen.view).toMatchObject({ state: 'failed', modelRefused: 'ghost-1' });
    expect(seen.view?.error).toContain('MODEL_NOT_EXPOSED');
  });
});

describe('agent.team: the retry shares the child limits', () => {
  it('gives the second try only the time the first left', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const seen: { view?: ChildView | undefined } = {};
    let tries = 0;
    const began = Date.now();
    const run = await runTeam({
      config: { model: LEAD_MODEL },
      lead: leadOf(seen, {
        name: 'slow',
        model: 'ghost-1',
        budget: { maxDurationSec: 10 },
      }),
      children: {
        slow: async (api) => {
          tries += 1;
          if (tries === 1) {
            // The refused try used up 9 of the child's 10 seconds.
            vi.setSystemTime(Date.now() + 9_000);
            throw new ModelRefused();
          }
          await nap(8_000, api.signal);
        },
      },
    });
    const elapsed = Date.now() - began;
    expect(startsOf(run.starts, 'slow').map((start) => start.model)).toEqual([
      'ghost-1',
      LEAD_MODEL,
    ]);
    expect(seen.view).toMatchObject({
      state: 'failed',
      outcome: 'exhausted',
      modelRefused: 'ghost-1',
    });
    // Cut off after the one second left (the fake clock only moved by the 9 seconds).
    expect(elapsed).toBeGreaterThanOrEqual(9_000);
    expect(elapsed).toBeLessThan(9_000 + 4_000);
  });

  it('does not retry when the first try used all the time', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const seen: { view?: ChildView | undefined } = {};
    const run = await runTeam({
      config: { model: LEAD_MODEL },
      lead: leadOf(seen, { name: 'late', model: 'ghost-1', budget: { maxDurationSec: 10 } }),
      children: {
        late: async () => {
          vi.setSystemTime(Date.now() + 11_000);
          throw new ModelRefused();
        },
      },
    });
    expect(startsOf(run.starts, 'late').map((start) => start.model)).toEqual(['ghost-1']);
    expect(seen.view?.state).toBe('failed');
    expect(seen.view?.error).toContain('MODEL_NOT_EXPOSED');
    expect(seen.view).not.toHaveProperty('modelRefused');
  });

  it('gives the second try the whole tool-call allowance, as the first used none', async () => {
    const seen: { view?: ChildView | undefined } = {};
    let tries = 0;
    const run = await runTeam({
      config: { model: LEAD_MODEL },
      refuseModels: ['ghost-1'],
      lead: leadOf(seen, {
        name: 'busy',
        model: 'ghost-1',
        writeScope: ['out/**'],
        budget: { maxToolCalls: 8 },
      }),
      children: {
        busy: async (api) => {
          tries += 1;
          for (let index = 0; index < 20; index += 1) {
            await api.call('workspace.file', 'create', {
              path: `out/f${String(index)}.txt`,
              content: String(index),
            });
          }
        },
      },
    });
    expect(tries).toBe(1);
    expect(startsOf(run.starts, 'busy')).toHaveLength(2);
    expect(seen.view).toMatchObject({
      state: 'failed',
      outcome: 'exhausted',
      modelRefused: 'ghost-1',
    });
    // The limit is the child's own 8, not 8 per try.
    expect(seen.view?.toolCalls).toBeLessThanOrEqual(8);
    expect(seen.view?.toolCalls).toBeGreaterThan(0);
  });
});
