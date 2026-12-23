import { describe, expect, it } from 'vitest';

import { ModelTeamLog } from '../../src/services/model-team-log';

function memento(initial?: unknown) {
  const values = new Map<string, unknown>([['clawAI.modelTeam.log.v1', initial]]);
  return {
    values,
    storage: {
      get: (key: string) => values.get(key),
      update: async (key: string, value: unknown) => {
        values.set(key, value);
      },
      keys: () => [...values.keys()],
    } as never,
  };
}

describe('ModelTeamLog', () => {
  it('keeps the newest twenty entries and reads them after a restart', async () => {
    const { storage } = memento();
    const log = new ModelTeamLog(storage, () => true);
    for (let index = 1; index <= 25; index += 1) await log.add('user-1', String(index));
    const restarted = new ModelTeamLog(storage, () => true);
    expect(restarted.entries('user-1')).toHaveLength(20);
    expect(restarted.entries('user-1')[0]).toBe('25');
  });

  it('shows nothing to another account, and does not mix the two', async () => {
    const { storage } = memento();
    const log = new ModelTeamLog(storage, () => true);
    await log.add('user-1', 'mine');
    expect(log.entries('user-2')).toEqual([]);
    await log.add('user-2', 'theirs');
    expect(log.entries('user-2')).toEqual(['theirs']);
  });

  it('writes nothing under zero data retention and removes what was stored', async () => {
    const { storage, values } = memento({ account: 'user-1', entries: ['old'] });
    const log = new ModelTeamLog(storage, () => false);
    await log.add('user-1', 'new');
    expect([...values.values()]).toEqual([undefined]);
    expect(log.entries('user-1')).toEqual(['new', 'old']);
  });

  it('treats a damaged log as empty', () => {
    const { storage } = memento({ entries: 'nope' });
    expect(new ModelTeamLog(storage, () => true).entries('user-1')).toEqual([]);
  });
});
