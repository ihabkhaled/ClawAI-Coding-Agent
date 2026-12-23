import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { AutoReviewCandidate, AutoReviewPort } from '../../src/core/auto-review.types';
import type { FeatureHost } from '../../src/services/feature-host.types';

const editor = vi.hoisted(() => ({
  settings: new Map<string, unknown>(),
  workspaceValues: new Map<string, unknown>(),
  commands: new Map<string, () => Promise<void>>(),
  trusted: true,
  configurationChanged: undefined as ((event: unknown) => void) | undefined,
  status: { text: '', tooltip: '', show: vi.fn(), hide: vi.fn(), dispose: vi.fn() },
  showQuickPick: vi.fn(),
  showWarningMessage: vi.fn(),
  showInformationMessage: vi.fn(),
}));

vi.mock('vscode', () => ({
  l10n: {
    t: (message: string, ...values: unknown[]) =>
      values.reduce<string>(
        (text, value, index) => text.replaceAll(`{${String(index)}}`, String(value)),
        message,
      ),
  },
  env: { language: 'en' },
  ConfigurationTarget: { Global: 1 },
  StatusBarAlignment: { Right: 2 },
  Disposable: class {
    constructor(readonly dispose: () => void) {}
  },
  window: {
    createStatusBarItem: () => editor.status,
    showQuickPick: editor.showQuickPick,
    showWarningMessage: editor.showWarningMessage,
    showInformationMessage: editor.showInformationMessage,
  },
  commands: {
    registerCommand: (id: string, run: () => Promise<void>) => {
      editor.commands.set(id, run);
      return { dispose: () => undefined };
    },
  },
  workspace: {
    get isTrusted() {
      return editor.trusted;
    },
    getConfiguration: () => ({
      inspect: (key: string) => ({
        globalValue: editor.settings.get(key),
        workspaceValue: editor.workspaceValues.get(key),
      }),
      update: async (key: string, value: unknown) => {
        editor.settings.set(key, value);
      },
    }),
    onDidChangeConfiguration: (listener: (event: unknown) => void) => {
      editor.configurationChanged = listener;
      return { dispose: () => undefined };
    },
  },
}));

const { registerReviewedAutoMode } =
  await import('../../src/services/features/reviewed-auto-mode-feature');

const ENABLED = 'reviewedAutoMode.enabled';
const MODEL = 'reviewedAutoMode.model';
const model = { key: 'OPENAI:reviewer', displayName: 'Reviewer One' };

const candidate: AutoReviewCandidate = {
  code: 'EXPLICIT_APPROVAL_REQUIRED',
  personRequired: false,
  toolName: 'workspace.files',
  operation: 'create',
  arguments: { rootKey: 'workspace-1', path: 'src/app.ts', content: 'export {};' },
  request: {
    runId: 'runtime:feature',
    invocationHash: `sha256:${'a'.repeat(64)}`,
    mode: 'ASK',
    risk: 'R1',
    effect: 'workspace-write',
    scope: {
      accountId: 'account:test',
      backendOrigin: 'https://claw.local',
      workspaceId: 'workspace:test',
      targetId: 'target:workspace',
      root: 'D:/workspace',
    },
    workspaceTrusted: true,
    userPresent: true,
    reversible: true,
    subject: { tool: 'workspace.files', operation: 'create', paths: ['src/app.ts'], domains: [] },
  },
};

function activate(userId = 'user-1') {
  const memory = new Map<string, unknown>();
  const attached: AutoReviewPort[] = [];
  const snapshot = { connected: true, user: { id: userId }, models: [model] };
  const ask = vi.fn(async ({ prompt }: { prompt: string }) =>
    JSON.stringify({
      id: /<<<CALL ([a-f0-9]{24})/u.exec(prompt)?.[1],
      verdict: 'approve',
      reason: 'An ordinary $(check) edit.',
    }),
  );
  const postNotice = vi.fn(async () => undefined);
  const host = {
    state: {
      snapshot,
      subscribe: (listener: (value: unknown) => void) => {
        listener(snapshot);
        return () => undefined;
      },
    },
    context: {
      globalState: {
        get: (key: string) => memory.get(key),
        update: async (key: string, value: unknown) => {
          memory.set(key, value);
        },
      },
    },
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    chatView: { postNotice },
    models: { ask },
    studio: {
      policy: {
        autoReview: {
          attach: (port: AutoReviewPort) => {
            attached.push(port);
            return () => attached.splice(attached.indexOf(port), 1);
          },
        },
      },
    },
  } as unknown as FeatureHost;
  const disposables = registerReviewedAutoMode(host);
  const [reviewer] = attached;
  if (reviewer === undefined) throw new Error('expected a reviewer');
  return { ask, attached, disposables, postNotice, reviewer, snapshot };
}

const run = async (name: string): Promise<void> => {
  await editor.commands.get(`clawAI.reviewedAutoMode.${name}`)?.();
};

/** Picks the only model, then answers the confirmation. */
function answerSetup(confirmation: string | undefined): void {
  editor.showQuickPick.mockImplementationOnce(async (items: readonly unknown[]) => items[0]);
  editor.showWarningMessage.mockResolvedValueOnce(confirmation);
}

describe('registerReviewedAutoMode', () => {
  beforeEach(() => {
    editor.settings.clear();
    editor.workspaceValues.clear();
    editor.commands.clear();
    editor.trusted = true;
    vi.clearAllMocks();
    editor.showQuickPick.mockReset();
    editor.showWarningMessage.mockReset();
  });

  it('is off by default and asks no model', async () => {
    const { ask, reviewer } = activate();

    await expect(reviewer.review(candidate)).resolves.toMatchObject({ cause: 'off' });

    expect(ask).not.toHaveBeenCalled();
    expect(editor.status.show).not.toHaveBeenCalled();
  });

  it('names the model and the meter before it starts, then counts and shows each review', async () => {
    const { ask, postNotice, reviewer } = activate();
    answerSetup('Turn on');

    await run('turnOn');
    await expect(reviewer.review(candidate)).resolves.toEqual({ kind: 'approved' });

    const [question, options] = editor.showWarningMessage.mock.calls[0] ?? [];
    expect(question).toContain('Reviewer One');
    expect(options).toMatchObject({ modal: true, detail: expect.stringContaining('own plan') });
    expect(ask.mock.calls[0]?.[0]).toMatchObject({ modelKey: model.key });
    expect(postNotice).toHaveBeenCalledWith(expect.stringContaining('Approved by the reviewer'));
    expect(editor.status.text).toContain('Reviewed: 1');
  });

  it('shows both the reviewer’s and the person’s decisions, with no icon from a model', async () => {
    const { reviewer } = activate();
    answerSetup('Turn on');
    await run('turnOn');
    await reviewer.review(candidate);
    reviewer.userDecided(candidate, 'path', false);
    editor.showQuickPick.mockResolvedValueOnce(undefined);

    await run('showDecisions');

    const items = editor.showQuickPick.mock.calls.at(-1)?.[0] as {
      label: string;
      detail?: string;
    }[];
    const labels = items.map((item) => item.label);
    expect(labels.some((label) => label.startsWith('Refused by you'))).toBe(true);
    expect(labels.some((label) => label.startsWith('Approved by the reviewer'))).toBe(true);
    expect(items.some((item) => item.detail?.includes('$(') === true)).toBe(false);
  });

  it('stays off when the confirmation is refused', async () => {
    const { ask, reviewer } = activate();
    answerSetup(undefined);

    await run('turnOn');
    await reviewer.review(candidate);

    expect(editor.settings.get(ENABLED)).toBeUndefined();
    expect(ask).not.toHaveBeenCalled();
  });

  it('does nothing on a setting alone: a settings file cannot confirm', async () => {
    editor.settings.set(ENABLED, true);
    editor.settings.set(MODEL, model.key);
    const { ask, reviewer } = activate();

    await expect(reviewer.review(candidate)).resolves.toMatchObject({ cause: 'off' });

    expect(ask).not.toHaveBeenCalled();
    expect(editor.status.text).toContain('setup needed');
  });

  it('ignores a repository that switches it on, and an untrusted workspace', async () => {
    editor.workspaceValues.set(ENABLED, true);
    const { reviewer } = activate();
    await expect(reviewer.review(candidate)).resolves.toMatchObject({ cause: 'off' });

    answerSetup('Turn on');
    await run('turnOn');
    editor.trusted = false;
    await expect(reviewer.review(candidate)).resolves.toMatchObject({ cause: 'off' });
  });

  it('needs a new confirmation for another model or another account', async () => {
    const { reviewer, snapshot } = activate();
    answerSetup('Turn on');
    await run('turnOn');

    snapshot.user.id = 'user-2';
    await expect(reviewer.review(candidate)).resolves.toMatchObject({ cause: 'off' });
    snapshot.user.id = 'user-1';
    editor.settings.set(MODEL, 'OPENAI:other');
    await expect(reviewer.review(candidate)).resolves.toMatchObject({ cause: 'off' });
  });

  it('asks for the confirmation when the user switches the setting on by hand', async () => {
    activate();
    editor.settings.set(ENABLED, true);
    answerSetup('Turn on');

    editor.configurationChanged?.({ affectsConfiguration: () => true });

    await vi.waitFor(() => {
      expect(editor.settings.get(MODEL)).toBe(model.key);
    });
  });

  it('turns off, and detaches when disposed', async () => {
    const { attached, disposables, reviewer } = activate();
    answerSetup('Turn on');
    await run('turnOn');

    await run('turnOff');
    await expect(reviewer.review(candidate)).resolves.toMatchObject({ cause: 'off' });
    for (const disposable of disposables) disposable.dispose();

    expect(attached).toEqual([]);
  });
});
