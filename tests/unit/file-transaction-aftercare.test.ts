import { describe, expect, it, vi } from 'vitest';

import { contentHash } from '../../src/core/file-transaction';
import { FileTransactionService } from '../../src/services/file-transaction-service';

import type { AfterEditPort } from '../../src/services/after-edit-service.types';
import type {
  FileSnapshot,
  FileTransactionAdapter,
} from '../../src/services/file-transaction-service';

const original = 'a = 1\n';

/** One file in memory, restored by rollback from the before-state like the real adapter. */
function memory(rootUri: FileTransactionAdapter['rootUri'] = () => 'file:///w') {
  const file = { text: original };
  const adapter: FileTransactionAdapter = {
    isTrusted: () => true,
    saveIfDirty: async () => undefined,
    snapshot: async (operation): Promise<FileSnapshot> => ({
      rootKey: operation.rootKey,
      path: operation.path,
      kind: 'file',
      hash: contentHash(file.text),
      bytes: new TextEncoder().encode(file.text),
      text: file.text,
    }),
    apply: async (_transaction, prepared) => {
      file.text = prepared[0]?.afterText ?? file.text;
    },
    rollback: async (_transaction, prepared) => {
      file.text = prepared[0]?.before.text ?? file.text;
    },
    rootUri,
  };
  return { file, adapter };
}

const update = (content: string) => ({
  transactionId: 'transaction-1',
  summary: 'Edit',
  operations: [
    {
      kind: 'update' as const,
      rootKey: 'workspace-1',
      path: 'src/a.ts',
      content,
      beforeHash: contentHash(original),
    },
  ],
});

function formatting(file: { text: string }) {
  const format = vi.fn<AfterEditPort['format']>(async (files) => {
    file.text = `${files[0]?.text.trimEnd() ?? ''};\n`;
    return new Map([[0, file.text]]);
  });
  const watch = vi.fn<AfterEditPort['watch']>(async () => undefined);
  return { format, watch };
}

describe('FileTransactionService after an edit', () => {
  it('reports the formatted hash and undoes edit and formatting in one step', async () => {
    const { file, adapter } = memory();
    const service = new FileTransactionService(adapter);
    const aftercare = formatting(file);
    service.aftercare = aftercare;
    const announced = vi.fn();
    service.onDidApply.subscribe(announced);

    const receipt = await service.apply(await service.preview(update('a = 2\n')), undefined, {
      format: true,
    });

    expect(file.text).toBe('a = 2;\n');
    expect(aftercare.format.mock.calls[0]?.[0]).toEqual([
      { root: 'file:///w', path: 'src/a.ts', created: false, text: 'a = 2\n' },
    ]);
    expect(receipt.touched[0]?.afterHash).toBe(contentHash('a = 2;\n'));
    expect(receipt.formatted).toEqual(['src/a.ts']);
    expect(announced.mock.calls[0]?.[0]).toMatchObject({ prepared: [{ afterText: 'a = 2;\n' }] });
    expect(service.undoDepth).toBe(1);

    await service.undoLast();
    expect(file.text).toBe(original);
    expect(service.undoDepth).toBe(0);
  });

  it('never formats a write that did not ask for it, such as a restored checkpoint', async () => {
    const { file, adapter } = memory();
    const service = new FileTransactionService(adapter);
    const aftercare = formatting(file);
    service.aftercare = aftercare;

    const receipt = await service.apply(await service.preview(update('a = 2\n')));

    expect(aftercare.format).not.toHaveBeenCalled();
    expect(receipt.formatted).toBeUndefined();
    expect(file.text).toBe('a = 2\n');
  });

  it('watches written text only, and leaves an unapproved root to the transaction', async () => {
    const { file, adapter } = memory();
    const service = new FileTransactionService(adapter);
    const aftercare = formatting(file);
    service.aftercare = aftercare;
    const { operations } = update('a = 2\n');
    await service.watch(
      [...operations, { kind: 'mkdir', rootKey: 'workspace-1', path: 'src/new' }],
      'run-1',
    );
    expect(aftercare.watch.mock.calls[0]?.slice(0, 2)).toEqual([
      [{ root: 'file:///w', path: 'src/a.ts', created: false }],
      'run-1',
    ]);

    const refusing = new FileTransactionService(
      memory(() => {
        throw new Error('not approved');
      }).adapter,
    );
    refusing.aftercare = aftercare;
    await refusing.watch(operations, 'run-1');
    expect(aftercare.watch.mock.calls[1]?.[0]).toEqual([]);
  });

  it('only writes when the feature is not there', async () => {
    const { file, adapter } = memory();
    const service = new FileTransactionService(adapter);
    await expect(service.watch(update('x').operations, 'run-1')).resolves.toBeUndefined();
    await service.apply(await service.preview(update('a = 2\n')), undefined, { format: true });
    expect(file.text).toBe('a = 2\n');
  });
});
