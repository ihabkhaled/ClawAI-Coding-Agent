import { beforeEach, describe, expect, it, vi } from 'vitest';

const shown = vi.hoisted(() => ({ show: vi.fn(), dispose: vi.fn() }));
const services = vi.hoisted(() => ({
  collect: vi.fn(),
  draw: vi.fn(),
  /** What the progress wrapper returns when the user cancels. */
  cancelled: false,
  private: new Set<string>(),
}));
const editor = vi.hoisted(() => {
  const state: { active: unknown; trusted: boolean } = { active: undefined, trusted: true };
  return state;
});
const handlers = vi.hoisted(() => new Map<string, () => Promise<void>>());
const ui = vi.hoisted(() => ({ info: vi.fn(), input: vi.fn(), find: vi.fn() }));

vi.mock('vscode', () => ({
  l10n: {
    t: (message: string, ...values: string[]) =>
      message.replaceAll(/\{(\d+)\}/gu, (_all, index: string) => values[Number(index)] ?? ''),
  },
  env: { language: 'en' },
  RelativePattern: class {
    constructor(
      readonly base: unknown,
      readonly pattern: string,
    ) {}
  },
  Uri: {
    joinPath: (base: { path: string }, ...parts: string[]) => ({
      path: [base.path, ...parts].join('/'),
    }),
  },
  window: {
    get activeTextEditor() {
      return editor.active;
    },
    showInformationMessage: ui.info,
    showInputBox: ui.input,
    showTextDocument: vi.fn(),
  },
  workspace: {
    get isTrusted() {
      return editor.trusted;
    },
    findFiles: ui.find,
    openTextDocument: vi.fn(),
  },
  commands: {
    registerCommand: (id: string, run: () => Promise<void>) => {
      handlers.set(id, run);
      return { dispose: vi.fn() };
    },
  },
}));
vi.mock('../../src/infrastructure/vscode-private-files', () => ({
  editorPrivateGuard: () => ({
    exclusionOf: (path: string) => (services.private.has(path) ? 'private' : undefined),
    assertAllowed: () => undefined,
  }),
}));
vi.mock('../../src/services/cancellable-progress', () => ({
  withCancellableProgress: async (
    _title: string,
    work: (signal: AbortSignal, report: (message: string) => void) => Promise<unknown>,
  ) => (services.cancelled ? undefined : work(new AbortController().signal, vi.fn())),
}));
vi.mock('../../src/services/command-failure-notice', () => ({
  withFailureNotice: async (run: () => Promise<void>) => run(),
}));
vi.mock('../../src/services/checked-files', () => ({
  CheckedFiles: {
    open: async () => ({
      folder: { path: '/w' },
      read: async (path: string) => (path === 'src/a.ts' ? {} : undefined),
    }),
  },
}));
vi.mock('../../src/services/code-page-panels', () => ({
  CodePagePanels: class {
    show = shown.show;
    dispose = shown.dispose;
  },
}));
vi.mock('../../src/services/symbol-evidence-collector', () => ({
  collectSymbolEvidence: services.collect,
}));
vi.mock('../../src/services/code-map-service', () => ({ drawCodeMap: services.draw }));

import { registerCodeMap } from '../../src/services/features/code-map-feature';
import { registerSymbolExplainer } from '../../src/services/features/symbol-explainer-feature';

import type { CodePageContent } from '../../src/services/code-page-panels.types';
import type { FeatureHost } from '../../src/services/feature-host.types';

const uriA = { path: '/w/src/a.ts' };
const symbolResult = {
  evidence: {
    name: 'signIn',
    places: [{ id: 'P1', kind: 'definition', path: 'src/a.ts', line: 3, excerpt: '3| x' }],
    callersFound: 0,
    usesFound: 0,
    withheld: 0,
    languageService: false,
  },
  uris: new Map([['P1', uriA]]),
};

function textEditor(word: string, path = 'src/a.ts', wordRange: unknown = {}) {
  const calls: unknown[] = [];
  return {
    calls,
    document: {
      uri: { path },
      getWordRangeAtPosition: () => wordRange,
      getText: (range: unknown) => {
        calls.push(range);
        return word;
      },
    },
    selection: { active: { line: 1, character: 1 }, isEmpty: true },
  };
}

function host(user = 'u1') {
  const ask = vi.fn(
    async (_request: { prompt: string }) =>
      '{"claims":[{"topic":"purpose","text":"Signs in.","places":["P1"]}]}',
  );
  const runAgent = vi.fn(async () => undefined);
  const fake = {
    state: { snapshot: { user: { id: user }, routingMode: 'auto', selectedModel: 'm' } },
    models: { ask },
    coordinator: { openChat: vi.fn(async () => 's1'), runAgent },
    workspaceScope: {
      owns: (uri: { path: string }) => uri.path.startsWith('src/') || uri.path.startsWith('/w/'),
      relativePath: (uri: { path: string }) => uri.path.replace('/w/', ''),
    },
  } as unknown as FeatureHost;
  return { fake, ask, runAgent };
}

beforeEach(() => {
  vi.clearAllMocks();
  handlers.clear();
  services.cancelled = false;
  services.private.clear();
  editor.trusted = true;
  editor.active = textEditor('signIn');
  services.collect.mockResolvedValue(symbolResult);
});

describe("command 'clawAI.explainSymbol'", () => {
  const run = async (): Promise<void> => handlers.get('clawAI.explainSymbol')?.();

  it('shows a page with the claim linked to the place that was read', async () => {
    registerSymbolExplainer(host().fake);
    await run();
    const content = shown.show.mock.calls[0]?.[0] as CodePageContent;
    expect(content.page.title).toBe('signIn');
    expect(content.page.sections[0]?.items[0]).toMatchObject({
      text: 'Signs in.',
      links: [{ index: 0, label: 'src/a.ts:3' }],
    });
    expect(content.targets).toEqual([{ uri: uriA, line: 3 }]);
    expect(content.page.notes.join(' ')).toContain('No language service answered');
  });

  it('uses only the first line of a multi-line selection as the name', async () => {
    editor.active = textEditor('first line\nsecond line', 'src/a.ts', undefined);
    registerSymbolExplainer(host().fake);
    await run();
    expect(services.collect.mock.calls[0]?.[0].name).toBe('first line');
  });

  it('does not ask a model when the cursor is on blank space', async () => {
    editor.active = textEditor('   ');
    const { fake, ask } = host();
    registerSymbolExplainer(fake);
    await run();
    expect(ui.info).toHaveBeenCalledWith('Put the cursor on a name in a file, then try again.');
    expect(ask).not.toHaveBeenCalled();
    expect(shown.show).not.toHaveBeenCalled();
  });

  it('keeps the cache per account: another account asks again', async () => {
    const first = host('u1');
    const second = host('u2');
    registerSymbolExplainer(first.fake);
    await run();
    await run();
    expect(first.ask).toHaveBeenCalledTimes(1);
    registerSymbolExplainer(second.fake);
    await run();
    expect(second.ask).toHaveBeenCalledTimes(1);
  });

  it('shows nothing when the user cancels the progress', async () => {
    services.cancelled = true;
    const { fake, ask } = host();
    registerSymbolExplainer(fake);
    await run();
    expect(ask).not.toHaveBeenCalled();
    expect(shown.show).not.toHaveBeenCalled();
  });

  it('passes a model failure on and shows no page', async () => {
    const { fake, ask } = host();
    ask.mockRejectedValueOnce(new Error('provider down'));
    registerSymbolExplainer(fake);
    await expect(run()).rejects.toThrow('provider down');
    expect(shown.show).not.toHaveBeenCalled();
  });

  it('limits the follow-up question and starts no chat when it is closed', async () => {
    const { fake, runAgent } = host();
    registerSymbolExplainer(fake);
    await run();
    const content = shown.show.mock.calls[0]?.[0] as CodePageContent;
    ui.input.mockResolvedValue(undefined);
    await content.actions[0]?.run();
    expect(runAgent).not.toHaveBeenCalled();
    const options = ui.input.mock.calls[0]?.[0] as {
      validateInput: (value: string) => string | undefined;
    };
    expect(options.validateInput('x'.repeat(2_001))).toContain('2000');
    expect(options.validateInput('short')).toBeUndefined();
  });
});

describe("command 'clawAI.codeMap'", () => {
  const run = async (): Promise<void> => handlers.get('clawAI.codeMap')?.();
  const drawn = {
    map: {
      title: 'Sign in',
      dropped: 0,
      steps: [{ title: 'Form', detail: '', path: 'src/ui/login.ts', line: 12 }],
      arrows: [],
    },
    sent: [],
  };

  beforeEach(() => {
    ui.input.mockResolvedValue('  How does sign-in work?  ');
    services.draw.mockResolvedValue(drawn);
  });

  it('draws the trimmed question and shows a page whose step opens its line', async () => {
    registerCodeMap(host().fake);
    await run();
    expect(services.draw.mock.calls[0]?.[1]).toBe('How does sign-in work?');
    const content = shown.show.mock.calls[0]?.[0] as CodePageContent;
    expect(content.page.title).toBe('Sign in');
    expect(content.targets).toEqual([{ uri: { path: '/w/src/ui/login.ts' }, line: 12 }]);
    expect(content.page.notes).toHaveLength(1);
  });

  it('says nothing was sent and draws nothing when untrusted', async () => {
    editor.trusted = false;
    registerCodeMap(host().fake);
    await run();
    expect(ui.info).toHaveBeenCalledWith('A code map needs a trusted workspace.');
    expect(ui.input).not.toHaveBeenCalled();
    expect(services.draw).not.toHaveBeenCalled();
  });

  it('draws nothing for an empty question', async () => {
    ui.input.mockResolvedValue('  ');
    registerCodeMap(host().fake);
    await run();
    expect(services.draw).not.toHaveBeenCalled();
  });

  it('shows no page when cancelled during drawing', async () => {
    services.cancelled = true;
    registerCodeMap(host().fake);
    await run();
    expect(shown.show).not.toHaveBeenCalled();
  });

  it('leaves private files out of the list the model chooses from', async () => {
    services.private.add('secrets/key.txt');
    ui.find.mockResolvedValue([{ path: '/w/a.ts' }, { path: '/w/secrets/key.txt' }]);
    registerCodeMap(host().fake);
    await run();
    const ports = services.draw.mock.calls[0]?.[0] as {
      listFiles: () => Promise<readonly string[]>;
    };
    expect(await ports.listFiles()).toEqual(['a.ts']);
  });

  it('passes the failure on and shows no page', async () => {
    services.draw.mockRejectedValue(new Error('No file may be read'));
    registerCodeMap(host().fake);
    await expect(run()).rejects.toThrow('No file may be read');
    expect(shown.show).not.toHaveBeenCalled();
  });
});
