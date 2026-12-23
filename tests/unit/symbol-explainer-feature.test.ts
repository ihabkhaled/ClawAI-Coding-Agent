import { beforeEach, describe, expect, it, vi } from 'vitest';

const shown = vi.hoisted(() => ({ show: vi.fn(), dispose: vi.fn() }));
const collector = vi.hoisted(() => ({ collect: vi.fn() }));
const editor = vi.hoisted(() => {
  const state = { active: undefined as unknown, trusted: true };
  return state;
});
const handlers = vi.hoisted(() => ({ run: undefined as undefined | (() => Promise<void>) }));
const messages = vi.hoisted(() => ({ info: vi.fn(), input: vi.fn() }));

vi.mock('vscode', () => ({
  l10n: {
    t: (message: string, ...values: string[]) =>
      message.replaceAll(/\{(\d+)\}/gu, (_all, index: string) => values[Number(index)] ?? ''),
  },
  env: { language: 'en' },
  window: {
    get activeTextEditor() {
      return editor.active;
    },
    showInformationMessage: messages.info,
    showInputBox: messages.input,
  },
  workspace: {
    get isTrusted() {
      return editor.trusted;
    },
  },
  commands: {
    registerCommand: (_id: string, run: () => Promise<void>) => {
      handlers.run = run;
      return { dispose: vi.fn() };
    },
  },
}));
vi.mock('../../src/services/cancellable-progress', () => ({
  withCancellableProgress: async (
    _title: string,
    work: (signal: AbortSignal) => Promise<unknown>,
  ) => work(new AbortController().signal),
}));
vi.mock('../../src/services/command-failure-notice', () => ({
  withFailureNotice: async (run: () => Promise<void>) => run(),
}));
vi.mock('../../src/services/checked-files', () => ({
  CheckedFiles: {
    open: async () => ({ read: async (path: string) => (path === 'src/a.ts' ? {} : undefined) }),
  },
}));
vi.mock('../../src/services/code-page-panels', () => ({
  CodePagePanels: class CodePagePanels {
    show = shown.show;
    dispose = shown.dispose;
  },
}));
vi.mock('../../src/services/symbol-evidence-collector', () => ({
  collectSymbolEvidence: collector.collect,
}));

import { registerSymbolExplainer } from '../../src/services/features/symbol-explainer-feature';

import type { CodePageContent } from '../../src/services/code-page-panels.types';
import type { FeatureHost } from '../../src/services/feature-host.types';

const uriA = { toString: () => 'file:///w/src/a.ts' };
const uriB = { toString: () => 'file:///w/src/b.ts' };

function textEditor(path = 'src/a.ts', word = 'signIn') {
  return {
    document: {
      uri: { path },
      getWordRangeAtPosition: () => ({}),
      getText: () => word,
    },
    selection: { active: { line: 1, character: 1 }, isEmpty: true },
  };
}

function host(answer: string) {
  const ask = vi.fn(async () => answer);
  const runAgent = vi.fn(async () => undefined);
  const fake = {
    state: { snapshot: { user: { id: 'u1' }, routingMode: 'auto', selectedModel: 'm' } },
    models: { ask },
    coordinator: { openChat: vi.fn(async () => 's1'), runAgent },
    workspaceScope: {
      owns: (uri: { path: string }) => uri.path.startsWith('src/'),
      relativePath: (uri: { path: string }) => uri.path,
    },
  } as unknown as FeatureHost;
  return { fake, ask, runAgent };
}

const collected = {
  evidence: {
    name: 'signIn',
    places: [
      { id: 'P1', kind: 'definition', path: 'src/a.ts', line: 3, excerpt: '3| x' },
      { id: 'P2', kind: 'use', path: 'src/b.ts', line: 8, excerpt: '8| y' },
    ],
    callersFound: 0,
    usesFound: 1,
    withheld: 2,
    languageService: true,
  },
  uris: new Map([
    ['P1', uriA],
    ['P2', uriB],
  ]),
};

async function runWith(answer: string): Promise<{
  content: CodePageContent;
  ask: ReturnType<typeof host>['ask'];
  fake: FeatureHost;
  runAgent: ReturnType<typeof host>['runAgent'];
}> {
  const { fake, ask, runAgent } = host(answer);
  registerSymbolExplainer(fake);
  await handlers.run?.();
  const content = shown.show.mock.calls[0]?.[0] as CodePageContent;
  return { content, ask, fake, runAgent };
}

describe('explain this symbol', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    editor.active = textEditor();
    editor.trusted = true;
    handlers.run = undefined;
    collector.collect.mockResolvedValue(collected);
  });

  it('shows claims with links to checked places and marks one with none', async () => {
    const { content } = await runWith(
      JSON.stringify({
        claims: [
          { topic: 'purpose', text: 'Signs a user in.', places: ['P1'] },
          { topic: 'usage', text: 'Called from login.', places: ['P2', 'P99'] },
          { topic: 'watch', text: 'A guess.', places: ['P99'] },
        ],
      }),
    );
    const sections = content.page.sections;
    expect(sections.map(({ heading }) => heading)).toEqual([
      'What it does',
      'Who uses it',
      'What to watch for',
      'Places sent to the model',
    ]);
    expect(sections[0]?.items[0]).toMatchObject({
      text: 'Signs a user in.',
      links: [{ index: 0, label: 'src/a.ts:3' }],
    });
    expect(sections[1]?.items[0]?.links).toEqual([{ index: 1, label: 'src/b.ts:8' }]);
    expect(sections[2]?.items[0]).toMatchObject({ mark: 'No checked place', links: [] });
    expect(content.page.notes.join(' ')).toContain('2 place(s) were not read');
    expect(content.targets).toEqual([
      { uri: uriA, line: 3 },
      { uri: uriB, line: 8 },
    ]);
  });

  it('sends the model only text it read, marked as data', async () => {
    const { ask } = await runWith('{"claims":[{"topic":"purpose","text":"x","places":[]}]}');
    const [request] = ask.mock.calls[0] as unknown as [{ prompt: string }];
    expect(request.prompt).toContain('<data-place>');
    expect(request.prompt).toContain('place: src/b.ts:8');
  });

  it('asks the model once for the same text and again when it changes', async () => {
    const { fake, ask } = host('{"claims":[{"topic":"purpose","text":"x","places":[]}]}');
    registerSymbolExplainer(fake);
    await handlers.run?.();
    await handlers.run?.();
    expect(ask).toHaveBeenCalledTimes(1);
    collector.collect.mockResolvedValue({
      ...collected,
      evidence: {
        ...collected.evidence,
        places: [{ ...collected.evidence.places[0], excerpt: '3| changed' }],
      },
    });
    await handlers.run?.();
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it('explains nothing in an untrusted workspace', async () => {
    editor.trusted = false;
    const { fake, ask } = host('{}');
    registerSymbolExplainer(fake);
    await handlers.run?.();
    expect(messages.info).toHaveBeenCalledWith('Explaining a symbol needs a trusted workspace.');
    expect(collector.collect).not.toHaveBeenCalled();
    expect(ask).not.toHaveBeenCalled();
  });

  it('asks for a name when there is no editor or nothing under the cursor', async () => {
    editor.active = undefined;
    const { fake } = host('{}');
    registerSymbolExplainer(fake);
    await handlers.run?.();
    editor.active = textEditor('src/a.ts', '   ');
    await handlers.run?.();
    expect(messages.info).toHaveBeenCalledTimes(2);
    expect(shown.show).not.toHaveBeenCalled();
  });

  it('refuses a file that may not be sent, before any provider or model runs', async () => {
    editor.active = textEditor('src/.env');
    const { fake, ask } = host('{}');
    registerSymbolExplainer(fake);
    await expect(handlers.run?.()).rejects.toThrow(/not sent to a model/u);
    expect(collector.collect).not.toHaveBeenCalled();
    expect(ask).not.toHaveBeenCalled();
  });

  it('refuses a file outside the selected folder', async () => {
    editor.active = textEditor('elsewhere/x.ts');
    const { fake } = host('{}');
    registerSymbolExplainer(fake);
    await expect(handlers.run?.()).rejects.toThrow(/not sent to a model/u);
  });

  it('continues in an ordinary chat with no files attached', async () => {
    messages.input.mockResolvedValue('Why is it async?');
    const { content, runAgent } = await runWith(
      '{"claims":[{"topic":"purpose","text":"x","places":["P1"]}]}',
    );
    await content.actions[0]?.run();
    expect(runAgent).toHaveBeenCalledWith(
      expect.objectContaining({ contextMode: 'none', sessionId: 's1' }),
    );
    const [call] = runAgent.mock.calls[0] as unknown as [{ content: string }];
    expect(call.content.endsWith('Why is it async?')).toBe(true);
  });

  it('does not start a chat when the follow-up question is left empty', async () => {
    messages.input.mockResolvedValue('   ');
    const { content, runAgent } = await runWith(
      '{"claims":[{"topic":"purpose","text":"x","places":[]}]}',
    );
    await content.actions[0]?.run();
    expect(runAgent).not.toHaveBeenCalled();
  });

  it('returns its panel as a disposable', () => {
    const { fake } = host('{}');
    const disposables = registerSymbolExplainer(fake);
    expect(disposables.length).toBe(2);
  });
});
