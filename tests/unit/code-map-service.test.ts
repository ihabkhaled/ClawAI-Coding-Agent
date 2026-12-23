import { describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => ({
  l10n: {
    t: (message: string, ...values: string[]) =>
      message.replaceAll(/\{(\d+)\}/gu, (_all, index: string) => values[Number(index)] ?? ''),
  },
}));

import { drawCodeMap } from '../../src/services/code-map-service';

import type { CheckedFile } from '../../src/services/checked-files.types';
import type { CodeMapPorts } from '../../src/services/code-map-service.types';

const lines = [
  'import x from "x";',
  'export function signIn(user) {',
  '  return check(user);',
  '}',
];

function checked(path: string): CheckedFile {
  return { path, uri: { fsPath: path } as never, lines };
}

function setup(answers: readonly string[], readable: readonly string[] = ['src/auth.ts']) {
  const ask =
    vi.fn<(request: { title: string; prompt: string }, signal?: AbortSignal) => Promise<string>>();
  for (const answer of answers) ask.mockResolvedValueOnce(answer);
  const ports: CodeMapPorts = {
    models: { ask },
    files: {
      mayRead: async (path: string) => readable.includes(path),
      read: async (path: string) => (readable.includes(path) ? checked(path) : undefined),
    },
    listFiles: async () => ['src/auth.ts', 'src/other.ts', '.env', '../escape.ts', 'a\u0007b.ts'],
    language: 'en',
    report: vi.fn(),
  };
  return { ports, ask };
}

const choice = '{"files":["src/auth.ts","src/other.ts"],"words":["signIn"]}';
const goodMap = JSON.stringify({
  title: 'Sign in',
  steps: [
    {
      id: 'a',
      title: 'Start',
      path: 'src/auth.ts',
      line: 2,
      code: 'export function signIn(user) {',
    },
    { id: 'b', title: 'Check', path: 'src/auth.ts', line: 9, code: 'return check(user);' },
    { id: 'c', title: 'Made up', path: 'src/auth.ts', line: 1, code: 'this is not there' },
  ],
  arrows: [
    { from: 'a', to: 'b' },
    { from: 'a', to: 'c' },
  ],
});

describe('drawCodeMap', () => {
  it('asks twice and returns only checked steps, counting the dropped one', async () => {
    const { ports, ask } = setup([choice, goodMap]);
    const drawn = await drawCodeMap(ports, 'how does signIn work', new AbortController().signal);
    expect(ask).toHaveBeenCalledTimes(2);
    expect(drawn.map.steps.map(({ title, line }) => [title, line])).toEqual([
      ['Start', 2],
      ['Check', 3],
    ]);
    expect(drawn.map.arrows).toEqual([{ from: 0, to: 1, label: '' }]);
    expect(drawn.map.dropped).toBe(1);
    expect(drawn.sent.map(({ path }) => path)).toEqual(['src/auth.ts']);
  });

  it('offers only safe, readable names and never a file the guard refuses', async () => {
    const { ports, ask } = setup([choice, goodMap]);
    await drawCodeMap(ports, 'how does signIn work', new AbortController().signal);
    const first = ask.mock.calls[0]?.[0].prompt ?? '';
    expect(first).toContain('src/auth.ts');
    expect(first).not.toContain('src/other.ts');
    expect(first).not.toContain('.env');
    expect(first).not.toContain('escape.ts');
    expect(first).not.toContain('\u0007');
  });

  it('refuses when no file may be read', async () => {
    const { ports, ask } = setup([], []);
    await expect(drawCodeMap(ports, 'q', new AbortController().signal)).rejects.toThrow(
      /No file in this folder/u,
    );
    expect(ask).not.toHaveBeenCalled();
  });

  it('refuses when the model returns something that is not a map', async () => {
    const { ports } = setup([choice, 'I cannot draw that']);
    await expect(drawCodeMap(ports, 'q', new AbortController().signal)).rejects.toThrow(
      /did not return a usable map/u,
    );
  });

  it('refuses a map in which every place is invented', async () => {
    const invented = JSON.stringify({
      title: 't',
      steps: [{ id: 'a', title: 'x', path: 'src/auth.ts', line: 1, code: 'nothing like it' }],
    });
    const { ports } = setup([choice, invented]);
    await expect(drawCodeMap(ports, 'q', new AbortController().signal)).rejects.toThrow(
      /None of the 1 places/u,
    );
  });

  it('ignores a file the model chose that was not offered', async () => {
    const { ports } = setup(
      ['{"files":["src/secret.ts"]}', goodMap],
      ['src/auth.ts', 'src/secret.ts'],
    );
    const drawn = await drawCodeMap(ports, 'q', new AbortController().signal);
    expect(drawn.sent.map(({ path }) => path)).not.toContain('src/secret.ts');
  });

  it('stops when cancelled before the files are checked', async () => {
    const { ports, ask } = setup([choice, goodMap]);
    const controller = new AbortController();
    controller.abort();
    await expect(drawCodeMap(ports, 'q', controller.signal)).rejects.toThrow();
    expect(ask).not.toHaveBeenCalled();
  });
});
