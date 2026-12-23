import { describe, expect, it, vi } from 'vitest';

const settings = vi.hoisted(() => ({
  inspected: undefined as
    { globalValue?: unknown; workspaceValue?: unknown; workspaceFolderValue?: unknown } | undefined,
}));

vi.mock('vscode', () => ({
  ConfigurationTarget: { Global: 1, Workspace: 2 },
  l10n: { t: (message: string) => message },
  window: { showInputBox: vi.fn() },
  workspace: {
    getConfiguration: () => ({
      get: (): unknown => undefined,
      inspect: (key: string) => (key === 'autoCompact' ? settings.inspected : undefined),
      update: vi.fn(),
    }),
  },
}));

import { narrowAutoCompactionMode } from '../../src/core/compaction-trigger';
import { MAX_AUTOMATIC_COMPACTIONS_IN_A_ROW } from '../../src/core/compaction-trigger.constants';
import { AutoCompactionService } from '../../src/services/auto-compaction-service';
import { ConfigurationService } from '../../src/services/configuration-service';

describe('autoCompact comes from the user, not from a cloned folder', () => {
  it('ignores a repository that switches automatic compaction on', () => {
    settings.inspected = { workspaceValue: 'automatic', workspaceFolderValue: 'automatic' };

    expect(new ConfigurationService().read().autoCompact).toBe('prompt');
  });

  it('keeps the user own automatic choice', () => {
    settings.inspected = { globalValue: 'automatic' };

    expect(new ConfigurationService().read().autoCompact).toBe('automatic');
  });

  it('lets a repository make it stricter', () => {
    settings.inspected = { globalValue: 'automatic', workspaceValue: 'off' };

    expect(new ConfigurationService().read().autoCompact).toBe('off');
    expect(narrowAutoCompactionMode('automatic', ['prompt'])).toBe('prompt');
    expect(narrowAutoCompactionMode('prompt', ['automatic', 'junk'])).toBe('prompt');
  });
});

describe('a chain of automatic compactions ends by asking', () => {
  function harness() {
    const compact = vi.fn(async () => undefined);
    const compactSilently = vi.fn(async () => undefined);
    const service = new AutoCompactionService({
      mode: () => 'automatic',
      capacity: () => 10_000,
      busy: () => false,
      compact,
      compactSilently,
    });
    return { compact, compactSilently, service };
  }

  async function fillNewThread(service: AutoCompactionService, index: number) {
    return service.observe(`thread-${String(index)}`, 9_500);
  }

  it('compacts the allowed number of times, then falls back to the offer', async () => {
    const seat = harness();
    for (let index = 0; index < MAX_AUTOMATIC_COMPACTIONS_IN_A_ROW; index += 1) {
      expect(await fillNewThread(seat.service, index)).toBe('compact');
    }

    expect(await fillNewThread(seat.service, 99)).toBe('offer');
    expect(seat.compactSilently).toHaveBeenCalledTimes(MAX_AUTOMATIC_COMPACTIONS_IN_A_ROW);
    expect(seat.compact).toHaveBeenCalledTimes(1);
  });

  it('starts counting again when the user writes a message', async () => {
    const seat = harness();
    for (let index = 0; index < MAX_AUTOMATIC_COMPACTIONS_IN_A_ROW; index += 1) {
      await fillNewThread(seat.service, index);
    }
    seat.service.userSpoke();

    expect(await fillNewThread(seat.service, 50)).toBe('compact');
  });

  it('does not count the run a compaction starts as the user speaking', async () => {
    const seat = harness();
    let calls = 0;
    const service = new AutoCompactionService({
      mode: () => 'automatic',
      capacity: () => 10_000,
      busy: () => false,
      compact: seat.compact,
      compactSilently: async () => {
        calls += 1;
        service.userSpoke();
        if (calls < MAX_AUTOMATIC_COMPACTIONS_IN_A_ROW + 2) {
          await service.observe(`nested-${String(calls)}`, 9_500);
        }
      },
    });

    await service.observe('first', 9_500);

    expect(calls).toBe(MAX_AUTOMATIC_COMPACTIONS_IN_A_ROW);
    expect(seat.compact).toHaveBeenCalled();
  });
});
