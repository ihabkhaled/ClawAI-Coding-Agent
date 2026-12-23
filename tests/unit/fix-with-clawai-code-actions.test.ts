import { describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => ({
  l10n: { t: (message: string) => message },
  CodeActionKind: { QuickFix: 'quickfix' },
  CodeAction: class {
    public command?: { readonly arguments?: readonly unknown[]; readonly command: string };
    public diagnostics?: readonly unknown[];
    public constructor(
      public readonly title: string,
      public readonly kind: string,
    ) {}
  },
}));

const { FixWithClawAiCodeActionsProvider } =
  await import('../../src/services/fix-with-clawai-code-actions');

interface FakeRange {
  readonly start: { readonly character: number; readonly line: number };
  readonly end: { readonly character: number; readonly line: number };
  readonly overlapsRequested: boolean;
  intersection(_other: unknown): object | undefined;
}

function range(
  startLine: number,
  startCharacter: number,
  endLine: number,
  endCharacter: number,
  overlapsRequested = true,
): FakeRange {
  return {
    start: { line: startLine, character: startCharacter },
    end: { line: endLine, character: endCharacter },
    overlapsRequested,
    intersection(_other: unknown) {
      return overlapsRequested ? {} : undefined;
    },
  };
}

function diagnostic(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    range: range(2, 4, 2, 10),
    message: "Property 'x' does not exist.",
    source: 'ts',
    ...overrides,
  };
}

const document = { uri: { toString: () => 'file:///workspace/src/a.ts' } };
const requestedRange = range(0, 0, 0, 0);

function provider(
  workspaceTrusted = true,
  path = 'src/a.ts',
): InstanceType<typeof FixWithClawAiCodeActionsProvider> {
  return new FixWithClawAiCodeActionsProvider({
    workspaceTrusted: () => workspaceTrusted,
    relativePath: () => path,
  });
}

describe('FixWithClawAiCodeActionsProvider', () => {
  it('offers one quick fix per diagnostic that overlaps the range, filled in from it', () => {
    const actions = provider().provideCodeActions(
      document as never,
      requestedRange as never,
      { diagnostics: [diagnostic()] } as never,
    );

    expect(actions).toHaveLength(1);
    const action = actions[0] as unknown as {
      command: { command: string; arguments: [Record<string, unknown>] };
    };
    expect(action.command.command).toBe('clawAI.fixDiagnostic');
    expect(action.command.arguments[0]).toMatchObject({
      kind: 'diagnostic',
      path: 'src/a.ts',
      line: 3,
      column: 5,
      endLine: 3,
      endColumn: 11,
      source: 'ts',
      message: "Property 'x' does not exist.",
    });
  });

  it('skips a diagnostic that does not overlap the requested range', () => {
    const actions = provider().provideCodeActions(
      document as never,
      requestedRange as never,
      { diagnostics: [diagnostic({ range: range(9, 0, 9, 1, false) })] } as never,
    );

    expect(actions).toEqual([]);
  });

  it('returns no actions in an untrusted workspace', () => {
    const actions = provider(false).provideCodeActions(
      document as never,
      requestedRange as never,
      { diagnostics: [diagnostic()] } as never,
    );

    expect(actions).toEqual([]);
  });

  it('carries the numeric diagnostic code as a string', () => {
    const actions = provider().provideCodeActions(
      document as never,
      requestedRange as never,
      { diagnostics: [diagnostic({ code: 2339 })] } as never,
    );

    const action = actions[0] as unknown as { command: { arguments: [Record<string, unknown>] } };
    expect(action.command.arguments[0].code).toBe('2339');
  });

  it('leaves a review finding to its own "Fix This Finding" action, so there is one fix entry', () => {
    const actions = provider().provideCodeActions(
      document as never,
      requestedRange as never,
      {
        diagnostics: [
          diagnostic({ source: 'ClawAI review', code: 'finding-1' }),
          diagnostic({ message: 'other' }),
        ],
      } as never,
    );

    expect(actions).toHaveLength(1);
    const action = actions[0] as unknown as { command: { arguments: [Record<string, unknown>] } };
    expect(action.command.arguments[0].message).toBe('other');
  });

  it('offers nothing on a credential file', () => {
    const actions = provider(true, '.env').provideCodeActions(
      document as never,
      requestedRange as never,
      { diagnostics: [diagnostic()] } as never,
    );

    expect(actions).toEqual([]);
  });

  it('offers nothing on a file outside the selected folder', () => {
    const outside = new FixWithClawAiCodeActionsProvider({
      workspaceTrusted: () => true,
      relativePath: () => undefined,
    });

    expect(
      outside.provideCodeActions(
        document as never,
        requestedRange as never,
        { diagnostics: [diagnostic()] } as never,
      ),
    ).toEqual([]);
  });
});
