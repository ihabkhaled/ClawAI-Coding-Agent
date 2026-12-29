import { describe, expect, it } from 'vitest';

import { commandOutput, editDiff } from '../../src/core/tool-detail';
import { TOOL_DIFF_LINES, TOOL_OUTPUT_LINES } from '../../src/core/tool-detail.constants';

const token = ['ghp', 'a1B2'.repeat(9)].join('_');

const change = (kind: string, path: string, before: string | undefined, after?: string) => ({
  operation: { kind, path },
  before: before === undefined ? { kind: 'missing' } : { kind: 'file', text: before },
  ...(after === undefined ? {} : { afterText: after }),
});

describe('commandOutput', () => {
  it('keeps the end, strips colour codes and masks secrets', () => {
    const lines = Array.from(
      { length: TOOL_OUTPUT_LINES + 60 },
      (_, index) => `line ${String(index)}`,
    );
    const found = commandOutput({
      stdout: lines.join('\n'),
      stderr: `\u001b[31mfail\u001b[0m ${token}`,
    });

    expect(found?.truncated).toBe(true);
    expect(found?.output.split('\n')).toHaveLength(TOOL_OUTPUT_LINES);
    expect(found?.output).toContain('fail');
    expect(found?.output).not.toContain('\u001b');
    expect(found?.output).not.toContain(token);
  });

  it('bounds one huge line', () => {
    const found = commandOutput({ stdout: 'x'.repeat(100_000), stderr: '' });
    expect(found?.output).toHaveLength(4_000);
    expect(found?.truncated).toBe(true);
  });

  it('says when a command was left running', () => {
    expect(commandOutput({ background: true })?.background).toBe(true);
  });

  it.each([undefined, null, 'text', 7, {}, { stdout: 5, stderr: null }, { stdout: ' \n' }])(
    'has nothing to show for %j',
    (structured) => {
      expect(commandOutput(structured)).toBeUndefined();
    },
  );
});

describe('editDiff', () => {
  it('counts and shows a patch with a little context', () => {
    const before = 'a\nb\nc\nd\ne\nf\ng\nh\nold\ni\n';
    const diff = editDiff([
      change('patch', 'src/a.ts', before, before.replace('old', 'new\nmore')),
    ]);

    expect(diff).toMatchObject({ added: 2, removed: 1, truncated: false });
    expect(diff?.lines.map((line) => line.sign + line.text)).toEqual([
      ' f',
      ' g',
      ' h',
      '-old',
      '+new',
      '+more',
      ' i',
    ]);
  });

  it('shows a create and a delete', () => {
    expect(editDiff([change('create', 'a.ts', undefined, 'x\ny\n')])).toMatchObject({
      added: 2,
      removed: 0,
    });
    expect(editDiff([change('delete', 'a.ts', 'x\n')])?.lines).toEqual([{ sign: '-', text: 'x' }]);
  });

  it('names each file and caps the lines', () => {
    const long = 'z\n'.repeat(200);
    const diff = editDiff([
      change('create', 'a.ts', undefined, long),
      change('create', 'b.ts', undefined, long),
    ]);
    expect(diff?.added).toBe(400);
    expect(diff?.lines).toHaveLength(TOOL_DIFF_LINES);
    expect(diff?.lines[0]).toEqual({ sign: '@', text: 'a.ts' });
    expect(diff?.truncated).toBe(true);
  });

  it.each(['.env', 'config/.env.local', 'keys/server.pem', 'secrets.json'])(
    'gives counts but no text for %s',
    (path) => {
      expect(editDiff([change('update', path, 'A=1\n', 'A=2\n')])).toMatchObject({
        added: 1,
        removed: 1,
        lines: [],
      });
    },
  );

  it('masks a secret in an ordinary file', () => {
    const diff = editDiff([change('create', 'a.ts', undefined, `const t = '${token}';\n`)]);
    expect(JSON.stringify(diff)).not.toContain(token);
  });

  it('has nothing for a rename, a binary file or no change at all', () => {
    expect(editDiff([change('rename', 'a.ts', 'x')])).toBeUndefined();
    expect(editDiff([change('update', 'a.png', 'x')])).toBeUndefined();
    expect(editDiff([])).toBeUndefined();
  });
});
