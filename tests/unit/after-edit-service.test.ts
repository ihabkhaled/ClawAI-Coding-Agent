import { describe, expect, it, vi } from 'vitest';

import { MAX_REPAIR_ROUNDS } from '../../src/core/after-edit-checks.constants';
import { AfterEditService } from '../../src/services/after-edit-service';
import { FORMAT_BUDGET_MS } from '../../src/services/after-edit-service.constants';

import type { ProblemReading } from '../../src/core/after-edit-checks.types';
import type { AfterEditDependencies } from '../../src/services/after-edit-service.types';

const target = { root: 'file:///w', path: 'src/a.ts', created: false };
const clean: ProblemReading = { checked: true, problems: [], textHash: '0' };
const broken: ProblemReading = {
  checked: true,
  problems: [{ line: 2, column: 1, message: 'no x', lineText: 'x' }],
  textHash: '1',
};

function setup(overrides: Partial<AfterEditDependencies> = {}) {
  const read = vi.fn(async (): Promise<ProblemReading> => clean);
  const format = vi.fn(async (): Promise<string | undefined> => 'formatted');
  const stopped = vi.fn();
  const service = new AfterEditService({
    problems: { read },
    formatter: { format },
    isTrusted: () => true,
    checksProblems: () => true,
    formatsFiles: () => true,
    stopped,
    ...overrides,
  });
  return { service, read, format, stopped };
}

describe('AfterEditService checks', () => {
  it('returns only the errors the edit added', async () => {
    const { service, read } = setup();
    const watch = await service.watch([target], 'run');
    read.mockResolvedValue(broken);

    await expect(watch?.finish()).resolves.toMatchObject({ status: 'new-errors', total: 1 });
  });

  it('does not look for old errors in a file the agent creates', async () => {
    const { service, read } = setup();
    const watch = await service.watch([{ ...target, created: true }], 'run');
    expect(read).not.toHaveBeenCalled();
    read.mockResolvedValue(broken);
    await expect(watch?.finish()).resolves.toMatchObject({ status: 'new-errors' });
  });

  it('stops after the repair rounds, tells the user once and waits no more', async () => {
    const { service, read, stopped } = setup();
    const statuses: (string | undefined)[] = [];
    for (let edit = 0; edit < MAX_REPAIR_ROUNDS + 2; edit += 1) {
      const watch = await service.watch([{ ...target, created: edit === 0 }], 'run');
      read.mockResolvedValue(broken);
      statuses.push((await watch?.finish())?.status);
    }
    expect(statuses).toEqual(['new-errors', 'new-errors', 'new-errors', 'stopped', 'stopped']);
    expect(stopped).toHaveBeenCalledTimes(1);
    expect(stopped).toHaveBeenCalledWith(['src/a.ts']);

    read.mockClear();
    await (await service.watch([target], 'run'))?.finish();
    expect(read).not.toHaveBeenCalled();
  });

  it('reports not checked, and never fails the edit, when the editor throws', async () => {
    const { service, read } = setup();
    read.mockRejectedValue(new Error('gone'));
    const watch = await service.watch([target], 'run');
    await expect(watch?.finish()).resolves.toMatchObject({ status: 'not-checked' });
  });

  it.each([
    ['the setting is off', { checksProblems: () => false }, 'src/a.ts'],
    ['the workspace is not trusted', { isTrusted: () => false }, 'src/a.ts'],
    ['the file is a notebook', {}, 'src/a.IPYNB'],
  ])('reads nothing when %s', async (_reason, overrides, path) => {
    const { service, read } = setup(overrides);
    await expect(service.watch([{ ...target, path }], 'run')).resolves.toBeUndefined();
    expect(read).not.toHaveBeenCalled();
  });
});

describe('AfterEditService formatting', () => {
  const file = { ...target, text: 'written' };

  it('skips a formatter that fails and keeps the other files', async () => {
    const { service, format } = setup();
    format.mockRejectedValueOnce(new Error('formatter crashed'));
    const formatted = await service.format([file, { ...file, path: 'src/b.ts' }]);
    expect([...formatted]).toEqual([[1, 'formatted']]);
  });

  it.each([
    ['the setting is off', { formatsFiles: () => false }],
    ['the workspace is not trusted', { isTrusted: () => false }],
  ])('runs no formatter when %s', async (_reason, overrides) => {
    const { service, format } = setup(overrides);
    expect((await service.format([file])).size).toBe(0);
    expect(format).not.toHaveBeenCalled();
  });

  it('leaves the rest as written once the time for the edit is used up', async () => {
    let now = 0;
    const { service, format } = setup({ now: () => now });
    format.mockImplementation(async () => {
      now += FORMAT_BUDGET_MS;
      return 'formatted';
    });
    expect((await service.format([file, file, file])).size).toBe(1);
    expect(format).toHaveBeenCalledTimes(1);
  });

  it('formats nothing after the run was cancelled', async () => {
    const { service, format } = setup();
    expect((await service.format([file], AbortSignal.abort())).size).toBe(0);
    expect(format).not.toHaveBeenCalled();
  });
});
