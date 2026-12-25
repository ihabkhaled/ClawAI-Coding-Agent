import { describe, expect, it, vi } from 'vitest';

// These tests use made-up folders; the private-file lists have their own tests.
vi.mock('../../src/infrastructure/vscode-private-files', () => ({
  editorPrivateGuard: () => ({ exclusionOf: () => undefined, assertAllowed: () => undefined }),
}));
vi.mock('vscode', () => ({
  l10n: { t: (message: string) => message },
  Uri: { joinPath: () => ({ fsPath: 'unused' }) },
}));

import { contentHash } from '../../src/core/file-transaction';
import {
  VscodeFilesystemToolExecutor,
  workspaceFilesystemToolDefinition,
} from '../../src/infrastructure/vscode-filesystem-tool-executor';
import { FileTransactionService } from '../../src/services/file-transaction-service';
import { RuntimeEditReview } from '../../src/services/runtime-edit-review';
import { SafeEditService } from '../../src/services/safe-edit-service';

import type { RuntimeJsonValue } from '../../src/core/runtime/runtime-json-value';
import type { ToolInvocation } from '../../src/core/runtime/runtime-tool-contracts';
import type { FileTransactionAdapter } from '../../src/services/file-transaction-service';
import type { EditPreview } from '../../src/services/safe-edit-service';

const BEFORE = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', ''].join(
  '\n',
);
/** Two changes far enough apart to be listed one by one. */
const AFTER = BEFORE.replace('one', 'ONE').replace('nine', 'NINE');
const hash = (text: string): string => contentHash(new TextEncoder().encode(text));

interface Reviewer {
  readonly approve?: boolean;
  /** The text the reviewer typed into the right-hand pane, by path. */
  readonly edits?: ReadonlyMap<string, string>;
  /** Which of the listed changes the reviewer refuses. */
  readonly reject?: (index: number) => boolean;
}

function lab(reviewer: Reviewer = {}, request?: string, start: string = BEFORE) {
  const files = new Map([['src/a.txt', start]]);
  const adapter: FileTransactionAdapter = {
    isTrusted: () => true,
    saveIfDirty: async () => undefined,
    snapshot: async (operation) => {
      const text = files.get(operation.path);
      const identity = { rootKey: operation.rootKey, path: operation.path };
      if (text === undefined) return { ...identity, kind: 'missing', hash: null };
      return { ...identity, kind: 'file', hash: hash(text), text };
    },
    apply: async (_transaction, prepared) => {
      for (const entry of prepared) {
        if (entry.operation.kind === 'delete') files.delete(entry.operation.path);
        else files.set(entry.operation.path, entry.afterText ?? '');
      }
    },
    rollback: async () => undefined,
    rootUri: () => ({ scheme: 'file', fsPath: 'D:/workspace', toString: () => 'file:///w' }),
  };
  const staged: EditPreview[][] = [];
  const edits = new SafeEditService(
    {
      isTrusted: () => true,
      preview: async () => ({ workspaceFolderUri: '', previews: [] }),
      applyAtomically: async () => true,
    },
    async () => false,
  );
  const review = new RuntimeEditReview(() => adapter as never);
  review.attach({
    edits,
    requestOf: () => (request === undefined ? undefined : { prompt: 'composed', request }),
    diff: {
      stage: (previews) => {
        staged.push(previews);
        return 'preview-1';
      },
      edits: () => reviewer.edits ?? new Map(),
    },
  });
  const ask = vi.fn(async () => {
    const open = edits.hunkReviews.current;
    open?.changes.forEach((change, index) => {
      if (reviewer.reject?.(index) === true) edits.hunkReviews.decide(open.id, change.id, false);
    });
    return reviewer.approve ?? true;
  });
  const executor = new VscodeFilesystemToolExecutor(
    adapter as never,
    new FileTransactionService(adapter),
    { record: () => undefined },
    undefined,
    undefined,
    undefined,
    review,
  );
  const run = async (invocation: ToolInvocation) => {
    const approved = await review.around(invocation, undefined, ask);
    return { approved, output: approved ? await executor.execute(invocation) : undefined };
  };
  return { files, staged, ask, run, review, edits };
}

function call(operation: string, operations: RuntimeJsonValue[]): ToolInvocation {
  return {
    schemaVersion: '2.0',
    invocationId: 'invocation:review-0001',
    runId: 'runtime:review-0001',
    turnId: 'turn:review-0001',
    toolName: 'workspace.files',
    toolVersion: workspaceFilesystemToolDefinition.version,
    operation,
    arguments: { transaction: { transactionId: 't-1', summary: 'Change', operations } },
    targetId: 'target:workspace',
    epochs: { account: 1, workspace: 1, target: 1, policy: 1 },
    idempotencyKey: 'idempotency:review-0001',
    requestedAt: '2026-12-24T08:00:00.000Z',
  };
}

const target = { rootKey: 'workspace-1', path: 'src/a.txt', beforeHash: hash(BEFORE) };
const update = call('update', [{ ...target, kind: 'update', content: AFTER }]);

describe('the editable diff behind a Runtime V2 file approval', () => {
  it('stages before and after, and writes the proposal as it is when nothing is changed', async () => {
    const { files, staged, run } = lab();

    const result = await run(update);

    expect(staged[0]).toEqual([
      { path: 'src/a.txt', rootKey: 'workspace-1', before: BEFORE, after: AFTER },
    ]);
    expect(files.get('src/a.txt')).toBe(AFTER);
    expect(result.output?.structured).not.toHaveProperty('reviewerNote');
  });

  it('writes what the reviewer typed, and tells the model', async () => {
    const { files, run } = lab({ edits: new Map([['src/a.txt', 'typed by the reviewer\n']]) });

    const result = await run(update);

    expect(files.get('src/a.txt')).toBe('typed by the reviewer\n');
    expect(result.output?.structured).toMatchObject({
      reviewerNote: expect.stringContaining('src/a.txt'),
    });
  });

  it('keeps one change and refuses another', async () => {
    const { files, run } = lab({ reject: (index) => index === 0 });

    await run(update);

    expect(files.get('src/a.txt')).toBe(BEFORE.replace('nine', 'NINE'));
  });

  it('writes a corrected patch as the whole text', async () => {
    const { files, run } = lab({ edits: new Map([['src/a.txt', 'corrected\n']]) });

    await run(
      call('patch', [{ ...target, kind: 'patch', hunks: [{ before: 'one', after: 'ONE' }] }]),
    );

    expect(files.get('src/a.txt')).toBe('corrected\n');
  });

  it('counts everything rejected as a refusal, and writes nothing', async () => {
    const { files, run } = lab({ reject: () => true });

    await expect(run(update)).resolves.toMatchObject({ approved: false });
    expect(files.get('src/a.txt')).toBe(BEFORE);
  });

  it('writes nothing when the reviewer says no', async () => {
    const { files, run, edits } = lab({ approve: false });

    await expect(run(update)).resolves.toMatchObject({ approved: false });
    expect(files.get('src/a.txt')).toBe(BEFORE);
    expect(edits.hunkReviews.current).toBeUndefined();
  });

  it('refuses a file that changed while it was being reviewed', async () => {
    const { files, review, ask, run } = lab();
    ask.mockImplementationOnce(async () => {
      files.set('src/a.txt', 'typed during the review\n');
      return true;
    });

    await expect(run(update)).rejects.toThrow('File changed after review');
    expect(files.get('src/a.txt')).toBe('typed during the review\n');
    expect(review.take(update.invocationId)).toBeUndefined();
  });

  it('clears the diff, and still asks, for a call it cannot show', async () => {
    const { staged, ask, review } = lab();

    await review.around(call('update', [{ kind: 'update' }]), undefined, ask);

    expect(staged).toEqual([[]]);
    expect(ask).toHaveBeenCalledOnce();
  });

  it('leaves every other call to the ordinary card', async () => {
    const { staged, ask, review } = lab();

    await review.around({ ...update, toolName: 'workspace.process' }, undefined, ask);

    expect(staged).toEqual([]);
    expect(ask).toHaveBeenCalledOnce();
  });
});

describe('a "ONE FILE ONLY: small patch" request on Runtime V2', () => {
  const long = 'line\n'.repeat(200);
  const rewrite = call('update', [
    { ...target, beforeHash: hash(long), kind: 'update', content: 'line\n' },
  ]);

  it('refuses a rewrite that throws most of the file away', async () => {
    const { files, run } = lab({}, 'ONE FILE ONLY: src/a.txt add only one line', long);

    await expect(run(rewrite)).rejects.toThrow('Rejected destructive whole-file replacement');
    expect(files.get('src/a.txt')).toBe(long);
  });

  it('allows it when the user asked to replace the entire file', async () => {
    const request = 'ONE FILE ONLY: src/a.txt small patch, or replace the entire file';
    const { files, run } = lab({}, request, long);

    await run(rewrite);

    expect(files.get('src/a.txt')).toBe('line\n');
  });

  it('leaves every other request alone', async () => {
    const { files, run } = lab({}, 'Tidy this file', long);

    await run(rewrite);

    expect(files.get('src/a.txt')).toBe('line\n');
  });
});

describe('a file saved with other line endings', () => {
  const windows = BEFORE.replaceAll('\n', '\r\n');
  const rewrite = call('update', [
    { ...target, beforeHash: hash(windows), kind: 'update', content: AFTER },
  ]);

  it('is written as proposed, with no claim that the user changed it', async () => {
    const { files, run } = lab({}, undefined, windows);

    const result = await run(rewrite);

    expect(result.output?.structured).not.toHaveProperty('reviewerNote');
    expect(files.get('src/a.txt')).toBe(AFTER);
  });
});
