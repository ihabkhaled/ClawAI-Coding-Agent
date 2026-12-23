import { describe, expect, it, vi } from 'vitest';

import { SafeEditService } from '../../src/services/safe-edit-service';

import type { EditPlan } from '../../src/core/edit-plan';
import type {
  EditConfirmation,
  EditReview,
  WorkspaceEditPort,
} from '../../src/services/safe-edit-service';

/** A workspace that refuses a stale review and undoes, like the real adapter. */
function memoryWorkspace(files: Map<string, string>) {
  let backup: EditReview | undefined;
  const applyAtomically = vi.fn(async (plan: EditPlan, review: EditReview) => {
    for (const [index, file] of plan.files.entries()) {
      const preview = review.previews[index];
      if (preview?.path !== file.path || preview.after !== (file.content ?? null)) {
        throw new Error('The review does not match the plan.');
      }
      if ((files.get(file.path) ?? null) !== preview.before) {
        throw new Error('A workspace file changed during review.');
      }
    }
    for (const file of plan.files) {
      if (file.content === undefined) files.delete(file.path);
      else files.set(file.path, file.content);
    }
    backup = review;
    return true;
  });
  const workspace: WorkspaceEditPort = {
    isTrusted: () => true,
    preview: async (plan) => ({
      workspaceFolderUri: 'memory:///workspace',
      previews: plan.files.map((file) => ({
        path: file.path,
        before: files.get(file.path) ?? null,
        after: file.content ?? null,
      })),
    }),
    applyAtomically,
    undoLast: async () => {
      for (const preview of backup?.previews ?? []) {
        if ((files.get(preview.path) ?? null) !== preview.after) return false;
        if (preview.before === null) files.delete(preview.path);
        else files.set(preview.path, preview.before);
      }
      return backup !== undefined;
    },
  };
  return { workspace, applyAtomically };
}

function reviewing(
  workspace: WorkspaceEditPort,
  rejectedIds: string[],
  confirmation: boolean | EditConfirmation = true,
  during: () => void = () => undefined,
): SafeEditService {
  const service: SafeEditService = new SafeEditService(workspace, async () => {
    const review = service.hunkReviews.current;
    for (const id of rejectedIds) service.hunkReviews.decide(review?.id ?? '', id, false);
    during();
    return confirmation;
  });
  return service;
}

function update(path: string, content: string): EditPlan {
  return { summary: 'Update', files: [{ path, operation: 'update', content }] };
}

describe('SafeEditService change by change', () => {
  it('applies the accepted changes, reports the rejected one, and undoes exactly that', async () => {
    const files = new Map([['a.ts', 'a\nb\nc\n']]);
    const service = reviewing(memoryWorkspace(files).workspace, ['0.0']);

    const result = await service.previewAndApply(update('a.ts', 'A\nb\nC\n'));

    expect(files.get('a.ts')).toBe('a\nb\nC\n');
    expect(result).toMatchObject({
      applied: true,
      rejected: [{ id: '0.0', path: 'a.ts' }],
      plan: { files: [{ content: 'a\nb\nC\n' }] },
    });
    await expect(service.undoLast()).resolves.toBe(true);
    expect(files.get('a.ts')).toBe('a\nb\nc\n');
  });

  it('lists small changes in a CRLF file for an LF proposal and keeps the file CRLF', async () => {
    const files = new Map([['a.ts', 'a\r\nb\r\nc\r\n']]);
    const service = reviewing(memoryWorkspace(files).workspace, ['0.1']);

    await service.previewAndApply(update('a.ts', 'A\nb\nC\n'));

    expect(files.get('a.ts')).toBe('A\r\nb\r\nc\r\n');
    await expect(service.undoLast()).resolves.toBe(true);
    expect(files.get('a.ts')).toBe('a\r\nb\r\nc\r\n');
  });

  it('writes nothing when every change was rejected', async () => {
    const files = new Map([['a.ts', 'a\n']]);
    const { workspace, applyAtomically } = memoryWorkspace(files);

    const result = await reviewing(workspace, ['0.0']).previewAndApply(update('a.ts', 'b\n'));

    expect(result).toMatchObject({ applied: false, rejected: [{ id: '0.0' }] });
    expect(applyAtomically).not.toHaveBeenCalled();
  });

  it('keeps the old file when a rename was rejected', async () => {
    const files = new Map([
      ['old.ts', 'a\nb\n'],
      ['x.ts', 'x\n'],
    ]);
    const service = reviewing(memoryWorkspace(files).workspace, ['0.0']);

    await service.previewAndApply({
      summary: 'Move',
      files: [
        { path: 'old.ts', operation: 'delete' },
        { path: 'new.ts', operation: 'create', content: 'a\nb\n' },
        { path: 'x.ts', operation: 'update', content: 'y\n' },
      ],
    });

    expect([...files]).toEqual([
      ['old.ts', 'a\nb\n'],
      ['x.ts', 'y\n'],
    ]);
  });

  const interrupted: [string, string[], boolean | EditConfirmation][] = [
    ['a rejection', ['0.0'], true],
    [
      'a correction',
      [],
      { approved: true, previewId: 'preview', edits: new Map([['a.ts', 'A\nb\nsee\n']]) },
    ],
  ];

  it.each(interrupted)(
    'refuses a file that changed during a review with %s',
    async (_name, rejectedIds, confirmation) => {
      const files = new Map([['a.ts', 'a\nb\nc\n']]);
      const { workspace } = memoryWorkspace(files);
      const service = reviewing(workspace, rejectedIds, confirmation, () => {
        files.set('a.ts', 'typed by the user\n');
      });

      await expect(service.previewAndApply(update('a.ts', 'A\nb\nC\n'))).rejects.toThrow(
        /changed during review/u,
      );
      expect(files.get('a.ts')).toBe('typed by the user\n');
    },
  );

  it('never applies an edit that was not approved, whatever was accepted', async () => {
    const files = new Map([['a.ts', 'a\n']]);
    const { workspace, applyAtomically } = memoryWorkspace(files);

    const result = await reviewing(workspace, [], false).previewAndApply(update('a.ts', 'b\n'));

    expect(result.applied).toBe(false);
    expect(applyAtomically).not.toHaveBeenCalled();
  });

  it('closes the review even when the confirmation fails', async () => {
    const service = new SafeEditService(memoryWorkspace(new Map()).workspace, async () => {
      throw new Error('cancelled');
    });
    await expect(service.previewAndApply(update('a.ts', 'b\n'))).rejects.toThrow('cancelled');
    expect(service.hunkReviews.current).toBeUndefined();
  });
});
