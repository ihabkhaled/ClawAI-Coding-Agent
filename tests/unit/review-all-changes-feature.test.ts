import { beforeEach, describe, expect, it } from 'vitest';

import { runAsOwner } from '../../src/core/run-owner';
import {
  encoder,
  host,
  openedResources,
  pickLabel,
  resetHost,
  run,
  setup,
  sideText,
} from '../helpers/review-changes-kit';

beforeEach(resetHost);

describe('review all changes', () => {
  it('opens Runtime V2 edits in one tab, key files first, against the content before the run', async () => {
    const { apply, publish } = setup({ 'src/a.ts': 'not committed', 'old.md': 'old' });
    publish(['agent']);
    await apply({ kind: 'create', path: 'package-lock.json', content: '{}' });
    await apply({ kind: 'delete', path: 'old.md' });
    await apply({ kind: 'update', path: 'src/a.ts', content: 'changed' });
    publish([]);

    await run('clawAI.reviewAllChanges');

    expect(host.execute).toHaveBeenCalledWith(
      'vscode.changes',
      expect.any(String),
      expect.any(Array),
    );
    const resources = openedResources();
    expect(resources.map(([file]) => String(file))).toEqual([
      'file:///one/src/a.ts',
      'file:///one/old.md',
      'file:///one/package-lock.json',
    ]);
    const [edited, deleted, created] = resources;
    expect(sideText(edited?.[1])).toBe('not committed');
    expect(String(edited?.[2])).toBe('file:///one/src/a.ts');
    expect(sideText(deleted?.[1])).toBe('old');
    expect(deleted?.[2]).toBeUndefined();
    expect(created?.[1]).toBeUndefined();
  });

  it('shows reviewed edit plans too', async () => {
    const { disk, edits, publish } = setup({ 'a.ts': 'after' });
    publish(['agent']);
    await edits.announce({
      workspaceFolderUri: 'file:///one',
      previews: [{ path: 'a.ts', before: 'before', after: 'after' }],
    });
    expect(disk.size).toBe(1);
    await run('clawAI.reviewAllChanges');
    expect(sideText(openedResources()[0]?.[1])).toBe('before');
  });

  it('offers the review once when the run ends, and keeps it through a run that changes nothing', async () => {
    const { apply, publish } = setup();
    publish(['agent']);
    await apply({ kind: 'create', path: 'a.ts', content: 'a' });
    expect(host.window.showInformationMessage).not.toHaveBeenCalled();
    publish([]);
    publish([]);
    await vi.waitFor(() => {
      expect(host.window.showInformationMessage).toHaveBeenCalledWith(
        'Files changed by ClawAI: 1.',
        'Review changes',
      );
    });
    publish(['chat']);
    publish([]);
    expect(host.window.showInformationMessage).toHaveBeenCalledTimes(1);
    await run('clawAI.reviewAllChanges');
    expect(openedResources()).toHaveLength(1);
  });

  it('starts again with the next run that changes a file, a resumed one included', async () => {
    const { apply, publish } = setup();
    publish(['agent']);
    await apply({ kind: 'create', path: 'a.ts', content: 'a' });
    publish([]);
    publish([], { resumed: 'running' });
    await apply({ kind: 'create', path: 'b.ts', content: 'b' });
    publish([], { resumed: 'completed' });
    await run('clawAI.reviewAllChanges');
    expect(openedResources().map(([file]) => String(file))).toEqual(['file:///one/b.ts']);
  });

  it('stays quiet when the notice is switched off', async () => {
    host.notice.value = false;
    const { apply, publish } = setup();
    publish(['agent']);
    await apply({ kind: 'create', path: 'a.ts', content: 'a' });
    publish([]);
    await new Promise((resolve) => setImmediate(resolve));
    expect(host.window.showInformationMessage).not.toHaveBeenCalled();
  });

  it('shows the notice by default, and a repository cannot switch it off', async () => {
    host.notice.repository = false;
    const { apply, publish } = setup();
    publish(['agent']);
    await apply({ kind: 'create', path: 'a.ts', content: 'a' });
    publish([]);
    await vi.waitFor(() => {
      expect(host.window.showInformationMessage).toHaveBeenCalledWith(
        'Files changed by ClawAI: 1.',
        'Review changes',
      );
    });
  });

  it('shows the notice when the user turned it on explicitly', async () => {
    host.notice.value = true;
    const { apply, publish } = setup();
    publish(['agent']);
    await apply({ kind: 'create', path: 'a.ts', content: 'a' });
    publish([]);
    await vi.waitFor(() => {
      expect(host.window.showInformationMessage).toHaveBeenCalledTimes(1);
    });
  });

  it('with the notice off the review command still opens the changes', async () => {
    host.notice.value = false;
    const { apply, publish } = setup();
    publish(['agent']);
    await apply({ kind: 'create', path: 'a.ts', content: 'a' });
    publish([]);
    await run('clawAI.reviewAllChanges');
    expect(openedResources()).toHaveLength(1);
    expect(host.window.showInformationMessage).not.toHaveBeenCalledWith(
      'Files changed by ClawAI: 1.',
      'Review changes',
    );
  });

  it('leaves out a sub-agent worktree outside the workspace', async () => {
    const { apply } = setup();
    await apply({ kind: 'create', path: 'a.ts', content: 'a', rootKey: 'worktree' });
    await run('clawAI.reviewAllChanges');
    expect(host.execute).not.toHaveBeenCalled();
  });

  it('does nothing in an untrusted workspace and forgets when the folders change', async () => {
    const { apply } = setup();
    await apply({ kind: 'create', path: 'a.ts', content: 'a' });
    host.workspace.isTrusted = false;
    await run('clawAI.reviewAllChanges');
    host.workspace.isTrusted = true;
    host.foldersChanged.fire();
    await run('clawAI.reviewAllChanges');
    expect(host.execute).not.toHaveBeenCalled();
  });

  it('cannot smuggle a link into a notice through a file name', async () => {
    const { apply } = setup();
    await apply({ kind: 'create', path: '[open](evil).png', content: 'a\0b' });
    await run('clawAI.reviewAllChanges');
    const message = String(host.window.showInformationMessage.mock.calls[0]?.[0]);
    expect(message).toContain('Not opened');
    expect(message).not.toContain('](');
  });
});

describe('undo from the review', () => {
  it('undoes one file and leaves the others', async () => {
    const { apply, read } = setup({ 'a.ts': 'one', 'b.ts': 'one' });
    await apply({ kind: 'update', path: 'a.ts', content: 'two' });
    await apply({ kind: 'update', path: 'b.ts', content: 'two' });
    pickLabel('a.ts');
    await run('clawAI.undoReviewedChanges');
    expect([read('a.ts'), read('b.ts')]).toEqual(['one', 'two']);
    await run('clawAI.reviewAllChanges');
    expect(openedResources().map(([file]) => String(file))).toEqual(['file:///one/b.ts']);
  });

  it('undoes everything after a confirmation, renames and new files included', async () => {
    const { apply, disk, read } = setup({ 'a.ts': 'one', 'c.ts': 'moved' });
    await apply({ kind: 'update', path: 'a.ts', content: 'two' });
    await apply({ kind: 'create', path: 'new.ts', content: 'new' });
    await apply({ kind: 'rename', path: 'c.ts', destination: 'd.ts' });
    pickLabel('All files');
    await run('clawAI.undoReviewedChanges');
    expect(read('a.ts')).toBe('two');

    host.window.showWarningMessage.mockResolvedValue('Undo');
    await run('clawAI.undoReviewedChanges');
    expect([...disk.keys()].sort()).toEqual(['a.ts', 'c.ts']);
    expect([read('a.ts'), read('c.ts')]).toEqual(['one', 'moved']);
  });

  it('refuses a file that changed since, and writes nothing', async () => {
    const { apply, disk, read } = setup({ 'a.ts': 'one' });
    await apply({ kind: 'update', path: 'a.ts', content: 'two' });
    disk.set('a.ts', encoder.encode('two and mine'));
    pickLabel('a.ts');
    await run('clawAI.undoReviewedChanges');
    expect(read('a.ts')).toBe('two and mine');
    expect(host.window.showWarningMessage).toHaveBeenCalledWith(
      'Not undone: a.ts. Also edited outside ClawAI.',
    );
  });

  it('refuses a file that changes while the question is open', async () => {
    const { apply, disk, read } = setup({ 'a.ts': 'one' });
    await apply({ kind: 'update', path: 'a.ts', content: 'two' });
    host.window.showQuickPick.mockImplementation(async (items: { label: string }[]) => {
      disk.set('a.ts', encoder.encode('typed meanwhile'));
      return items[0];
    });
    await run('clawAI.undoReviewedChanges');
    expect(read('a.ts')).toBe('typed meanwhile');
  });

  it('waits for a running request', async () => {
    const { apply, publish, read } = setup({ 'a.ts': 'one' });
    publish(['agent']);
    await apply({ kind: 'update', path: 'a.ts', content: 'two' });
    await run('clawAI.undoReviewedChanges');
    expect(host.window.showQuickPick).not.toHaveBeenCalled();
    expect(read('a.ts')).toBe('two');
  });
});

describe('two runs at once', () => {
  it('lists and undoes only the files of the run whose box was used', async () => {
    const { apply, ask, publish, read, reply } = setup({ 'shared.ts': 'start' });
    publish(['agent', 'agent']);
    await runAsOwner('a', () => apply({ kind: 'create', path: 'a.ts', content: 'a' }));
    await runAsOwner('b', () => apply({ kind: 'create', path: 'b.ts', content: 'b' }));
    await runAsOwner('a', () => apply({ kind: 'update', path: 'shared.ts', content: 'by a' }));
    await runAsOwner('b', () => apply({ kind: 'update', path: 'shared.ts', content: 'by b' }));
    publish([]);

    await ask({ action: 'summary', requestId: 'a' });
    const box = reply.mock.calls[0]?.[0] as { run: string; files: { path: string }[] };
    expect(box.files.map(({ path }) => path).sort()).toEqual(['a.ts', 'shared.ts']);

    host.window.showQuickPick.mockImplementation(async (items: unknown[]) => items[0]);
    host.window.showWarningMessage.mockResolvedValue('Undo');
    await ask({ action: 'undo', run: box.run });

    expect(read('a.ts')).toBeUndefined();
    expect(read('b.ts')).toBe('b');
    expect(read('shared.ts')).toBe('by b');
  });
});
