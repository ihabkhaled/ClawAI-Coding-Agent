import { describe, expect, it, vi } from 'vitest';

import { SafeEditService } from '../../src/services/safe-edit-service';

import type { EditPlan } from '../../src/core/edit-plan';
import type { AfterEditPort } from '../../src/services/after-edit-service.types';
import type { WorkspaceEditPort } from '../../src/services/safe-edit-service';

const plan: EditPlan = {
  summary: 'Update',
  files: [
    { path: 'gone.ts', operation: 'delete' },
    { path: 'a.ts', operation: 'update', content: 'a = 2\n' },
  ],
};

function setup(approved = true, aftercare: Partial<AfterEditPort> = {}) {
  const amendLast = vi.fn<NonNullable<WorkspaceEditPort['amendLast']>>();
  const applyAtomically = vi.fn<WorkspaceEditPort['applyAtomically']>(async () => true);
  const service = new SafeEditService(
    {
      isTrusted: () => true,
      preview: async (proposed) => ({
        workspaceFolderUri: 'file:///w',
        previews: proposed.files.map((file) => ({
          path: file.path,
          before: 'a = 1\n',
          after: file.content ?? null,
        })),
      }),
      applyAtomically,
      amendLast,
    },
    async () => approved,
  );
  const finish = vi.fn(async () => ({
    status: 'new-errors' as const,
    note: 'The editor reports 1 new errors.',
    problems: '<editor-problems>[]</editor-problems>',
    total: 1,
  }));
  const port = {
    watch: vi.fn<AfterEditPort['watch']>(async () => ({ finish })),
    format: vi.fn<AfterEditPort['format']>(async () => new Map([[0, 'a = 2;\n']])),
  };
  service.aftercare = { ...port, ...aftercare };
  return { service, amendLast, applyAtomically, finish, port };
}

describe('SafeEditService after an edit', () => {
  it('returns the formatted plan, keeps undo in step and carries the new errors', async () => {
    const { service, amendLast, applyAtomically, port } = setup();

    const result = await service.previewAndApply(plan);

    expect(port.watch.mock.calls[0]?.[0]).toEqual([
      { root: 'file:///w', path: 'a.ts', created: false },
    ]);
    expect(port.format.mock.calls[0]?.[0]).toEqual([
      { root: 'file:///w', path: 'a.ts', created: false, text: 'a = 2\n' },
    ]);
    expect(result).toMatchObject({
      applied: true,
      newErrors: 1,
      plan: { files: [{ operation: 'delete' }, { path: 'a.ts', content: 'a = 2;\n' }] },
      previews: [{ after: null }, { before: 'a = 1\n', after: 'a = 2;\n' }],
    });
    expect(result.modelNote).toContain('<editor-problems>');
    expect(result.modelNote).toContain('["a.ts"]');
    expect(amendLast.mock.calls[0]?.[0]).toBe(applyAtomically.mock.calls[0]?.[1]);
    expect(amendLast.mock.calls[0]?.[2].previews[1]?.after).toBe('a = 2;\n');
  });

  it('neither formats nor checks an edit the user refused', async () => {
    const { service, finish, port } = setup(false);
    await expect(service.previewAndApply(plan)).resolves.toMatchObject({ applied: false });
    expect(port.format).not.toHaveBeenCalled();
    expect(finish).not.toHaveBeenCalled();
  });

  it('adds nothing to the result when both are off', async () => {
    const { service, amendLast } = setup(true, {
      watch: async () => undefined,
      format: async () => new Map(),
    });
    const result = await service.previewAndApply(plan);
    expect(Object.keys(result).sort()).toEqual(['applied', 'previews']);
    expect(amendLast).not.toHaveBeenCalled();
  });
});
