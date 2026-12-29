import { beforeEach, describe, expect, it } from 'vitest';

import {
  host,
  openedResources,
  pickLabel,
  resetHost,
  setup,
  sideText,
} from '../helpers/review-changes-kit';

beforeEach(resetHost);

describe('turn summary', () => {
  const summary = { action: 'summary', requestId: 'r1' };

  it('answers with the line counts of each file the run changed', async () => {
    const { apply, ask, publish, reply } = setup({ 'src/a.ts': 'one\ntwo\n' });
    publish(['agent']);
    await apply({ kind: 'update', path: 'src/a.ts', content: 'one\nthree\nfour\n' });
    publish([]);

    await ask(summary);

    expect(reply).toHaveBeenCalledWith({
      requestId: 'r1',
      files: [{ path: 'src/a.ts', added: 2, removed: 1 }],
      added: 2,
      removed: 1,
      run: expect.any(String),
    });
  });

  it('says nothing for a turn that changed no file, even after one that did', async () => {
    const { apply, ask, publish, reply } = setup();
    publish(['agent']);
    await apply({ kind: 'create', path: 'a.ts', content: 'a' });
    publish([]);
    publish(['chat']);
    publish([]);

    await ask(summary);

    expect(reply).not.toHaveBeenCalled();
  });

  it('runs the existing review and ignores a message it cannot read', async () => {
    const { apply, ask, publish, reply } = setup();
    publish(['agent']);
    await apply({ kind: 'create', path: 'a.ts', content: 'a' });
    publish([]);

    await ask({ action: 'delete everything' });
    expect(host.execute).not.toHaveBeenCalled();
    await ask({ action: 'review' });

    expect(host.execute).toHaveBeenCalledWith(
      'vscode.changes',
      expect.any(String),
      expect.any(Array),
    );
    expect(reply).not.toHaveBeenCalled();
  });

  it('ignores an undo that names no run of the record', async () => {
    const { apply, ask, publish } = setup();
    publish(['agent']);
    await apply({ kind: 'create', path: 'a.ts', content: 'a' });
    publish([]);

    await ask({ action: 'undo', run: 'current' });

    expect(host.window.showQuickPick).not.toHaveBeenCalled();
  });
});

describe("an edit row's Open diff and Revert", () => {
  async function twoEdits() {
    const kit = setup({ 'a.ts': 'a0', 'b.ts': 'b0' });
    kit.publish(['agent']);
    const first = await kit.apply({ kind: 'update', path: 'a.ts', content: 'a1' }, 'model-chosen');
    const second = await kit.apply({ kind: 'update', path: 'b.ts', content: 'b1' }, 'model-chosen');
    kit.publish([]);
    return { ...kit, first, second };
  }

  it('opens only the files of that edit', async () => {
    const { ask, second } = await twoEdits();

    await ask({ action: 'diff', change: second });

    const resources = openedResources();
    expect(resources).toHaveLength(1);
    expect(sideText(resources[0]?.[1])).toBe('b0');
  });

  it('reverts only those files, and only after a yes', async () => {
    const { ask, read, first } = await twoEdits();

    await ask({ action: 'revert', change: first });
    expect(read('a.ts')).toBe('a1');

    host.window.showWarningMessage.mockResolvedValue('Undo');
    await ask({ action: 'revert', change: first });

    expect(read('a.ts')).toBe('a0');
    expect(read('b.ts')).toBe('b1');
  });

  it('refuses while a run is working, and ignores an unknown or malformed request', async () => {
    const { ask, publish, read, first } = await twoEdits();
    host.window.showWarningMessage.mockResolvedValue('Undo');

    await ask({ action: 'revert', change: 'transaction-99' });
    await ask({ action: 'diff', change: 'transaction-99' });
    await ask({ action: 'revert' });
    publish(['agent']);
    await ask({ action: 'revert', change: first });

    expect(host.execute).not.toHaveBeenCalled();
    expect(read('a.ts')).toBe('a1');
  });

  it('does nothing for the id the model chose, or a link from an earlier run', async () => {
    const { apply, ask, publish, read, first } = await twoEdits();
    publish(['agent']);
    await apply({ kind: 'update', path: 'a.ts', content: 'a2' }, 'model-chosen');
    publish([]);
    host.window.showWarningMessage.mockResolvedValue('Undo');

    for (const change of [first, 'model-chosen']) {
      await ask({ action: 'revert', change });
      await ask({ action: 'diff', change });
    }

    expect(host.execute).not.toHaveBeenCalled();
    expect(host.window.showWarningMessage).not.toHaveBeenCalled();
    expect(read('a.ts')).toBe('a2');
  });
});

describe("an older box's Undo", () => {
  async function boxOfFirstRun() {
    const kit = setup({ 'a.ts': 'a0', 'b.ts': 'b0' });
    kit.publish(['agent']);
    await kit.apply({ kind: 'update', path: 'a.ts', content: 'a1' });
    kit.publish([]);
    await kit.ask({ action: 'summary', requestId: 'r1' });
    const { run } = kit.reply.mock.calls[0]?.[0] as { run: string };
    return { ...kit, run };
  }

  it('undoes its own run while that is still the last one', async () => {
    const { ask, run } = await boxOfFirstRun();

    await ask({ action: 'undo', run });

    expect(host.window.showQuickPick).toHaveBeenCalled();
  });

  it('never undoes a newer run, and says why', async () => {
    const { apply, ask, publish, read, run } = await boxOfFirstRun();
    publish(['agent']);
    await apply({ kind: 'update', path: 'b.ts', content: 'b1' });
    publish([]);
    pickLabel('b.ts');

    await ask({ action: 'undo', run });

    expect(host.window.showQuickPick).not.toHaveBeenCalled();
    expect(host.window.showInformationMessage).toHaveBeenCalledWith(
      'A newer run has changed files since. Use the newest box to undo.',
    );
    expect(read('b.ts')).toBe('b1');
  });

  it('writes nothing when another run changes files while the question is open', async () => {
    const { apply, ask, publish, read, run } = await boxOfFirstRun();
    host.window.showQuickPick.mockImplementation(async (items: { label: string }[]) => {
      publish(['agent']);
      await apply({ kind: 'update', path: 'b.ts', content: 'b1' });
      publish([]);
      return items.find(({ label }) => label === 'b.ts') ?? items[0];
    });

    await ask({ action: 'undo', run });

    expect([read('a.ts'), read('b.ts')]).toEqual(['a1', 'b1']);
  });
});
