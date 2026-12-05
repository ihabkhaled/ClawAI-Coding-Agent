import { beforeEach, describe, expect, it, vi } from 'vitest';

const languagesMock = vi.hoisted(() => ({
  registerCodeLensProvider: vi.fn((selector: string, provider: unknown) => ({
    selector,
    provider,
    dispose: vi.fn(),
  })),
}));

vi.mock('vscode', () => ({
  languages: languagesMock,
  l10n: { t: (message: string) => message },
  CodeLens: class {
    public constructor(
      public readonly range: unknown,
      public readonly command: { readonly command: string; readonly title: string },
    ) {}
  },
}));

const { registerCodeLens } = await import('../../src/services/register-code-lens');

interface MockLens {
  readonly command: { readonly command: string };
}

interface CodeLensProviderLike {
  provideCodeLenses(document: unknown): MockLens[];
}

function registeredProvider(
  settings?: Parameters<typeof registerCodeLens>[0],
): CodeLensProviderLike {
  registerCodeLens(settings);
  const call = languagesMock.registerCodeLensProvider.mock.calls.at(-1);
  return call?.[1] as CodeLensProviderLike;
}

function documentWithLines(lineCount: number): unknown {
  return {
    lineCount,
    lineAt: () => ({ range: { line: 0 } }),
  };
}

describe('registerCodeLens', () => {
  beforeEach(() => {
    languagesMock.registerCodeLensProvider.mockClear();
  });

  it('registers one CodeLens provider for every document', () => {
    registerCodeLens();

    expect(languagesMock.registerCodeLensProvider).toHaveBeenCalledWith('*', expect.anything());
  });

  it('stays off by default, returning no lenses even for a real document', () => {
    const provider = registeredProvider();

    const lenses = provider.provideCodeLenses(documentWithLines(50));

    expect(lenses).toEqual([]);
  });

  it('offers explain, test and document once the setting is enabled', () => {
    const provider = registeredProvider({ isCodeLensEnabled: () => true });

    const lenses = provider.provideCodeLenses(documentWithLines(5_000));

    expect(lenses.map((lens) => lens.command.command)).toEqual([
      'clawAI.askSelection',
      'clawAI.generateTests',
      'clawAI.generateDocs',
    ]);
  });

  it('returns no lenses for an empty document even when enabled', () => {
    const provider = registeredProvider({ isCodeLensEnabled: () => true });

    const lenses = provider.provideCodeLenses(documentWithLines(0));

    expect(lenses).toEqual([]);
  });
});
