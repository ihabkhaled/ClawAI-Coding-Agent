import { beforeEach, describe, expect, it, vi } from 'vitest';

interface MockCodeAction {
  readonly title: string;
  readonly kind: string;
  command?: { readonly command: string; readonly title: string };
}

const languagesMock = vi.hoisted(() => ({
  registerCodeActionsProvider: vi.fn((selector: string, provider: unknown) => ({
    selector,
    provider,
    dispose: vi.fn(),
  })),
}));

vi.mock('vscode', () => ({
  languages: languagesMock,
  l10n: { t: (message: string) => message },
  CodeActionKind: { Empty: 'empty' },
  CodeAction: class {
    public command?: { readonly command: string; readonly title: string };
    public constructor(
      public readonly title: string,
      public readonly kind: string,
    ) {}
  },
}));

const { registerCodeActions } = await import('../../src/services/register-code-actions');

interface CodeActionProviderLike {
  provideCodeActions(
    document: unknown,
    range: unknown,
    context: unknown,
    token: { isCancellationRequested: boolean },
  ): MockCodeAction[];
}

function registeredProvider(): CodeActionProviderLike {
  registerCodeActions();
  const call = languagesMock.registerCodeActionsProvider.mock.calls.at(-1);
  return call?.[1] as CodeActionProviderLike;
}

describe('registerCodeActions', () => {
  beforeEach(() => {
    languagesMock.registerCodeActionsProvider.mockClear();
  });

  it('registers one code actions provider for every document', () => {
    registerCodeActions();

    expect(languagesMock.registerCodeActionsProvider).toHaveBeenCalledWith('*', expect.anything());
  });

  it('offers explain, test and document, each dispatching to the existing command', () => {
    const provider = registeredProvider();

    const actions = provider.provideCodeActions({}, {}, {}, { isCancellationRequested: false });

    expect(actions.map((action) => action.command?.command)).toEqual([
      'clawAI.askSelection',
      'clawAI.generateTests',
      'clawAI.generateDocs',
    ]);
    expect(actions.every((action) => action.title.length > 0)).toBe(true);
  });

  it('returns no actions once the request is already cancelled', () => {
    const provider = registeredProvider();

    const actions = provider.provideCodeActions({}, {}, {}, { isCancellationRequested: true });

    expect(actions).toEqual([]);
  });
});
