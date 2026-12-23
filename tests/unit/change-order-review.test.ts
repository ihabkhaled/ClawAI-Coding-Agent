import { describe, expect, it } from 'vitest';

import { ChangeLedger, MISSING_STATE, changeState } from '../../src/core/change-order-ledger';
import { buildChangeReview, stateText } from '../../src/core/change-order-review';
import { MAX_KEPT_FILE_BYTES, MAX_OPENED_BYTES } from '../../src/core/change-order.constants';
import { contentHash, fileTransactionSchema } from '../../src/core/file-transaction';

import type { ChangeState, CurrentFile } from '../../src/core/change-order.types';

const encoder = new TextEncoder();
const text = (value: string): ChangeState => changeState(encoder.encode(value));

/** A ledger and the files on disk, addressed by path. */
function workspace() {
  const ledger = new ChangeLedger();
  const disk = new Map<string, ChangeState>();
  return {
    ledger,
    disk,
    agent: (path: string, before: ChangeState, after: ChangeState, renamedFrom?: string) => {
      ledger.record({
        id: path,
        rootKey: 'root',
        path,
        before,
        after,
        ...(renamedFrom === undefined ? {} : { renamedFrom }),
      });
      disk.set(path, after);
    },
    review: () => {
      const current = new Map<string, CurrentFile>(
        [...disk].map(([path, state]) => [
          path,
          { state, hash: state.bytes === undefined ? null : contentHash(state.bytes) },
        ]),
      );
      return buildChangeReview(ledger.files, current);
    },
  };
}

describe('buildChangeReview', () => {
  it('shows the content before the first edit against the content now', () => {
    const { agent, review } = workspace();
    agent('src/a.ts', text('mine, not committed'), text('step 1'));
    agent('src/a.ts', text('step 1'), text('step 2'));
    const { rows, units, editedElsewhere } = review();
    expect(rows).toHaveLength(1);
    const [row] = rows;
    if (row === undefined) throw new Error('Expected one row.');
    expect(stateText(row.before)).toBe('mine, not committed');
    expect(stateText(row.after)).toBe('step 2');
    expect(row.live).toBe(true);
    expect(editedElsewhere).toEqual([]);
    expect(units[0]?.operations).toEqual([
      {
        kind: 'update',
        rootKey: 'root',
        path: 'src/a.ts',
        content: 'mine, not committed',
        beforeHash: contentHash('step 2'),
      },
    ]);
  });

  it('shows new and deleted files with one side only, and can take both back', () => {
    const { agent, review } = workspace();
    agent('src/new.ts', MISSING_STATE, text('new'));
    agent('src/old.ts', text('\uFEFFold'), MISSING_STATE);
    const { rows, units } = review();
    expect(rows.map(({ path, before, after }) => [path, before.exists, after.exists])).toEqual([
      ['src/new.ts', false, true],
      ['src/old.ts', true, false],
    ]);
    expect(units.map(({ operations }) => operations[0]?.kind)).toEqual(['delete', 'artifact']);
    const restored = units[1]?.operations[0];
    if (restored?.kind !== 'artifact') throw new Error('Expected the bytes to be restored.');
    // The byte order mark comes back too.
    expect(Buffer.from(restored.contentBase64, 'base64')).toEqual(Buffer.from('\uFEFFold'));
    expect(() =>
      fileTransactionSchema.parse({
        transactionId: 'review-undo:1',
        summary: 'Undo',
        operations: units.flatMap(({ operations }) => operations),
      }),
    ).not.toThrow();
  });

  it('shows a file moved twice as one rename and undoes both ends together', () => {
    const { agent, review } = workspace();
    agent('a.ts', text('body'), MISSING_STATE);
    agent('b.ts', MISSING_STATE, text('body'), 'a.ts');
    agent('b.ts', text('body'), MISSING_STATE);
    agent('c.ts', MISSING_STATE, text('body'), 'b.ts');
    const { rows, units } = review();
    expect(rows.map(({ path }) => path)).toEqual(['c.ts']);
    expect(rows[0]?.before.exists).toBe(true);
    expect(units).toHaveLength(1);
    expect(units[0]?.operations.map(({ kind, path }) => [kind, path])).toEqual([
      ['delete', 'c.ts'],
      ['artifact', 'a.ts'],
    ]);
  });

  it('leaves out a file that is back to where it started', () => {
    const { agent, disk, review } = workspace();
    agent('a.ts', text('one'), text('two'));
    agent('b.ts', MISSING_STATE, text('temporary'));
    agent('b.ts', text('temporary'), MISSING_STATE);
    disk.set('a.ts', text('one'));
    expect(review()).toEqual({ rows: [], unopened: [], editedElsewhere: [], units: [] });
  });

  it('follows an undo that went back to an earlier agent edit', () => {
    const { agent, disk, review } = workspace();
    agent('a.ts', text('one'), text('two'));
    agent('a.ts', text('two'), text('three'));
    disk.set('a.ts', text('two'));
    const { rows, editedElsewhere, units } = review();
    expect(rows.map(({ after, live }) => [stateText(after), live])).toEqual([['two', true]]);
    expect(editedElsewhere).toEqual([]);
    expect(units[0]?.refusal).toBeUndefined();
  });

  it('refuses to undo a file edited since, and does not show that edit as the agent’s', () => {
    const { agent, disk, review } = workspace();
    agent('a.ts', text('one'), text('two'));
    disk.set('a.ts', text('two and mine'));
    const { rows, units, editedElsewhere } = review();
    expect(rows.map(({ after, live }) => [stateText(after), live])).toEqual([['two', false]]);
    expect(editedElsewhere).toEqual(['a.ts']);
    expect(units[0]).toMatchObject({ refusal: 'edited-elsewhere', operations: [] });
  });

  it('splits a file the user edited during the run, and never undoes it', () => {
    const { agent, review } = workspace();
    agent('a.ts', text('one'), text('two'));
    agent('a.ts', text('two and mine'), text('three and mine'));
    const { rows, units } = review();
    expect(rows.map(({ before, after }) => [stateText(before), stateText(after)])).toEqual([
      ['one', 'two'],
      ['two and mine', 'three and mine'],
    ]);
    expect(units[0]?.refusal).toBe('edited-elsewhere');
  });

  it('refuses a file that could not be read again', () => {
    const { agent, disk, review } = workspace();
    agent('a.ts', text('one'), text('two'));
    disk.delete('a.ts');
    expect(review().units[0]?.refusal).toBe('edited-elsewhere');
  });

  it('names binary and very large files instead of opening them', () => {
    const { agent, review } = workspace();
    agent('logo.png', MISSING_STATE, changeState(Uint8Array.of(0x89, 0x50, 0, 0xff)));
    agent('nul.txt', MISSING_STATE, text('a\0b'));
    agent('big.ts', MISSING_STATE, text('x'.repeat(MAX_OPENED_BYTES + 1)));
    const { rows, unopened, units } = review();
    expect(rows).toEqual([]);
    expect([...unopened].sort()).toEqual(['big.ts', 'logo.png', 'nul.txt']);
    // A new file can be taken back without its content.
    expect(units.every(({ refusal }) => refusal === undefined)).toBe(true);
  });

  it('refuses to undo an update whose first content was too large to keep', () => {
    const { agent, review } = workspace();
    agent('huge.ts', text('x'.repeat(MAX_KEPT_FILE_BYTES + 1)), text('small'));
    expect(review().units[0]?.refusal).toBe('no-copy');
  });
});

describe('changeState', () => {
  it('ignores a byte order mark, which open editors do not report', () => {
    expect(text('\uFEFFsame').key).toBe(text('same').key);
  });
});
