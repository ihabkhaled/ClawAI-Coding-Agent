import { beforeEach, describe, expect, it, vi } from 'vitest';

const commands = vi.hoisted(() => ({ executeCommand: vi.fn() }));

vi.mock('vscode', () => ({ commands }));

import { collectSymbolEvidence } from '../../src/services/symbol-evidence-collector';

import type { CheckedFile } from '../../src/services/checked-files.types';
import type { SymbolEvidenceRequest } from '../../src/services/symbol-evidence-collector.types';

function uri(path: string) {
  return { toString: () => `file:///w/${path}`, path };
}

function location(path: string, line: number) {
  return { uri: uri(path), range: { start: { line: line - 1 } } };
}

const sources: Readonly<Record<string, readonly string[]>> = {
  'src/a.ts': Array.from({ length: 80 }, (_unused, index) => `a ${String(index + 1)}`),
  'src/b.ts': ['b 1', 'b 2', 'b 3', 'b 4', 'b 5', 'b 6'],
  'src/c.ts': ['c 1', 'c 2'],
};

function request(overrides: Partial<SymbolEvidenceRequest> = {}): SymbolEvidenceRequest {
  const read = vi.fn(async (path: string): Promise<CheckedFile | undefined> => {
    const lines = sources[path];
    return lines === undefined ? undefined : { path, uri: uri(path) as never, lines };
  });
  return {
    document: { uri: uri('src/a.ts') } as never,
    position: { line: 4, character: 2 } as never,
    selection: { isEmpty: true, start: { line: 4 }, end: { line: 4 } } as never,
    name: 'signIn',
    files: { read },
    relativePath: (target) =>
      (target as unknown as { path: string }).path.startsWith('src/')
        ? (target as unknown as { path: string }).path
        : undefined,
    signal: new AbortController().signal,
    ...overrides,
  };
}

function answers(map: Readonly<Record<string, unknown>>): void {
  commands.executeCommand.mockImplementation(async (command: string) => map[command]);
}

describe('collectSymbolEvidence', () => {
  beforeEach(() => {
    commands.executeCommand.mockReset();
  });

  it('reads the definition, callers and uses that exist and numbers them', async () => {
    answers({
      'vscode.executeDefinitionProvider': [location('src/a.ts', 10)],
      'vscode.executeReferenceProvider': [location('src/b.ts', 3)],
      'vscode.prepareCallHierarchy': [{ name: 'item' }],
      'vscode.provideIncomingCalls': [
        {
          from: { uri: uri('src/c.ts'), selectionRange: { start: { line: 0 } } },
          fromRanges: [{ start: { line: 1 } }],
        },
      ],
    });
    const { evidence, uris } = await collectSymbolEvidence(request());
    expect(evidence.places.map(({ id, kind, path, line }) => [id, kind, path, line])).toEqual([
      ['P1', 'definition', 'src/a.ts', 10],
      ['P2', 'caller', 'src/c.ts', 2],
      ['P3', 'use', 'src/b.ts', 3],
    ]);
    expect(evidence.languageService).toBe(true);
    expect(evidence.callersFound).toBe(1);
    expect(evidence.usesFound).toBe(1);
    expect(evidence.withheld).toBe(0);
    expect([...uris.keys()]).toEqual(['P1', 'P2', 'P3']);
    expect(evidence.places[0]?.excerpt).toContain('10| a 10');
  });

  it('accepts the link form some providers return', async () => {
    answers({
      'vscode.executeDefinitionProvider': [
        { targetUri: uri('src/b.ts'), targetSelectionRange: { start: { line: 1 } } },
      ],
    });
    const { evidence } = await collectSymbolEvidence(request());
    expect(evidence.places[0]).toMatchObject({ kind: 'definition', path: 'src/b.ts', line: 2 });
  });

  it('withholds a place outside the folder, one that is not readable and one past the file end', async () => {
    answers({
      'vscode.executeDefinitionProvider': [location('src/a.ts', 5)],
      'vscode.executeReferenceProvider': [
        location('node_modules/x/index.js', 1),
        location('src/missing.ts', 1),
        location('src/c.ts', 50),
        location('src/b.ts', 2),
      ],
    });
    const { evidence } = await collectSymbolEvidence(request());
    expect(evidence.places.map(({ path }) => path)).toEqual(['src/a.ts', 'src/b.ts']);
    expect(evidence.withheld).toBe(3);
  });

  it('never repeats a place the language service reported twice', async () => {
    answers({
      'vscode.executeDefinitionProvider': [location('src/a.ts', 5), location('src/a.ts', 5)],
      'vscode.executeReferenceProvider': [location('src/a.ts', 5)],
    });
    const { evidence } = await collectSymbolEvidence(request());
    expect(evidence.places).toHaveLength(1);
  });

  it('falls back to the lines around the cursor when no language service answers', async () => {
    commands.executeCommand.mockRejectedValue(new Error('no provider'));
    const { evidence } = await collectSymbolEvidence(request());
    expect(evidence.languageService).toBe(false);
    expect(evidence.places).toHaveLength(1);
    expect(evidence.places[0]).toMatchObject({ kind: 'here', path: 'src/a.ts', line: 5 });
    expect(evidence.places[0]?.excerpt.startsWith('1| a 1')).toBe(true);
  });

  it('uses the selected lines when something is selected', async () => {
    answers({});
    const { evidence } = await collectSymbolEvidence(
      request({
        selection: { isEmpty: false, start: { line: 9 }, end: { line: 11 } } as never,
      }),
    );
    expect(evidence.places[0]?.excerpt).toBe('10| a 10\n11| a 11\n12| a 12');
  });

  it('has no place at all for a file the guard refuses, rather than sending it', async () => {
    commands.executeCommand.mockResolvedValue(undefined);
    const { evidence } = await collectSymbolEvidence(
      request({ files: { read: async () => undefined } }),
    );
    expect(evidence.places).toEqual([]);
    expect(evidence.withheld).toBe(1);
  });

  it('limits what is read and spreads it over files', async () => {
    const uses = Array.from({ length: 40 }, (_unused, index) => location('src/a.ts', index + 20));
    answers({
      'vscode.executeDefinitionProvider': [location('src/a.ts', 1)],
      'vscode.executeReferenceProvider': [...uses, location('src/b.ts', 2)],
    });
    const { evidence } = await collectSymbolEvidence(request());
    expect(evidence.places.filter(({ kind }) => kind === 'use').length).toBeLessThanOrEqual(12);
    expect(evidence.places.some(({ path }) => path === 'src/b.ts')).toBe(true);
    expect(evidence.usesFound).toBe(41);
  });

  it('stops when the user cancels', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(collectSymbolEvidence(request({ signal: controller.signal }))).rejects.toThrow();
  });
});
