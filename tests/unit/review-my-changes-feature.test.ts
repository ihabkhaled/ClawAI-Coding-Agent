import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { SubAgentGraph } from '../../src/core/multi-agent-dag';
import type { FeatureHost } from '../../src/services/feature-host.types';

const ui = vi.hoisted(() => ({
  handlers: new Map<string, (argument?: unknown) => unknown>(),
  trusted: true,
  guidance: 'focus: security',
  confirm: vi.fn(),
  notify: vi.fn(),
  fail: vi.fn(),
}));
const openFixRun = vi.hoisted(() => vi.fn(() => Promise.resolve()));

vi.mock('../../src/services/open-fix-run', () => ({ openFixRun }));
vi.mock('../../src/services/command-failure-notice', () => ({
  withFailureNotice: async (run: () => Promise<void>) => {
    try {
      await run();
    } catch (error: unknown) {
      ui.fail(error instanceof Error ? error.message : String(error));
    }
  },
}));
vi.mock('vscode', () => {
  const disposable = { dispose: vi.fn() };
  return {
    ProgressLocation: { Notification: 15 },
    DiagnosticSeverity: { Error: 0, Warning: 1, Information: 2, Hint: 3 },
    CodeActionKind: { QuickFix: 'quickfix' },
    Range: class {
      constructor(readonly start?: unknown) {}
    },
    Diagnostic: class {
      constructor(readonly range?: unknown) {}
    },
    Uri: {
      joinPath: (base: { readonly path: string }, ...parts: string[]) => ({
        path: [base.path, ...parts].join('/'),
      }),
    },
    l10n: { t: (message: string) => message },
    languages: {
      createDiagnosticCollection: () => ({
        set: vi.fn(),
        delete: vi.fn(),
        clear: vi.fn(),
        dispose: vi.fn(),
      }),
      registerCodeActionsProvider: () => disposable,
    },
    commands: {
      executeCommand: () => Promise.resolve(),
      registerCommand: (id: string, handler: (argument?: unknown) => unknown) => {
        ui.handlers.set(id, handler);
        return disposable;
      },
    },
    window: {
      showQuickPick: () => Promise.resolve('Uncommitted changes'),
      showWarningMessage: ui.confirm,
      showInformationMessage: ui.notify,
      withProgress: (
        _options: unknown,
        task: (progress: unknown, token: unknown) => Promise<unknown>,
      ) => task({}, { onCancellationRequested: () => disposable }),
    },
    workspace: {
      get isTrusted() {
        return ui.trusted;
      },
      fs: {
        stat: () => Promise.resolve({ size: ui.guidance.length }),
        readFile: () => Promise.resolve(new TextEncoder().encode(ui.guidance)),
      },
    },
  };
});

const { registerReviewMyChanges } =
  await import('../../src/services/features/review-my-changes-feature');

const epochs = { account: 1, workspace: 1, target: 1, policy: 1 };
const reported = {
  title: 'Missing owner check',
  severity: 'high',
  confidence: 'high',
  path: 'src/auth.ts',
  line: 4,
  detail: 'Any user can read it.',
  remediation: 'Compare the owner.',
};

function setup() {
  let selected = 'one';
  const graphs: SubAgentGraph[] = [];
  const execute = vi.fn((candidate: unknown) => {
    const { operation } = candidate as { readonly operation: string };
    return Promise.resolve({
      output: operation === 'diff' ? 'diff --git a/src/auth.ts b/src/auth.ts\n+x\n' : '',
    });
  });
  const discard = vi.fn();
  // Each folder keeps the name it had when it was handed out, as a real folder does.
  const folder = () => {
    const name = selected;
    return { index: 0, name, uri: { path: name, toString: () => name } };
  };
  const host = {
    state: {
      snapshot: {
        routingMode: 'MANUAL_MODEL',
        selectedModel: 'GEMINI:a',
        models: [
          { key: 'GEMINI:a', provider: 'GEMINI', model: 'a', displayName: 'A', costClass: 'CHEAP' },
        ],
        generationQueue: { active: [], capacity: 2, pending: [] },
      },
    },
    logger: { error: vi.fn() },
    workspaceScope: { selectedFolder: folder, selectedFolderPath: () => selected },
    studio: {
      epochs,
      git: { execute },
      files: { workspaceRootUri: () => ({ fsPath: selected }) },
      stores: { findings: { discard } },
      subAgents: {
        run: (graph: SubAgentGraph) => {
          graphs.push(graph);
          return Promise.resolve([
            {
              taskId: 'review-security',
              status: 'succeeded',
              changedPaths: [],
              tokens: 1,
              toolCalls: 1,
              artifacts: [],
              findings: [reported, { ...reported, path: 'src/elsewhere.ts' }],
            },
          ]);
        },
      },
    },
  };
  registerReviewMyChanges(host as unknown as FeatureHost);
  return {
    host,
    graphs,
    execute,
    discard,
    select: (name: string) => {
      selected = name;
    },
  };
}

async function invoke(command: string, argument?: unknown): Promise<void> {
  await ui.handlers.get(command)?.(argument);
}

describe('registerReviewMyChanges', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    ui.handlers.clear();
    ui.trusted = true;
    ui.guidance = 'focus: security\ntools: workspace.process';
    ui.confirm.mockResolvedValue('Review');
  });

  it('lets REVIEW.md narrow the reviewers but never hand them a tool', async () => {
    const { graphs, discard } = setup();
    await invoke('clawAI.reviewMyChanges');
    expect(graphs[0]?.tasks.map((task) => task.taskId)).toEqual(['review-security']);
    const [task] = graphs[0]?.tasks ?? [];
    expect(task?.tools).not.toContain('workspace.process');
    expect(task?.riskCeiling).toBe('R0');
    expect(task?.worktreeId).toBe('workspace-1');
    expect(task?.modelPolicy.allowedModels).toEqual(['GEMINI/a']);
    expect(discard).toHaveBeenCalledWith([expect.objectContaining({ path: 'src/elsewhere.ts' })]);
  });

  it('sends a finding to a fix run as untrusted data', async () => {
    const { host } = setup();
    await invoke('clawAI.reviewMyChanges');
    await invoke('clawAI.fixReviewFinding', 'src/auth.ts:4:missing owner check');
    expect(openFixRun).toHaveBeenCalledWith(host, {
      path: 'src/auth.ts',
      range: { startLine: 4, startColumn: 1, endLine: 4, endColumn: 1 },
      message: expect.stringContaining('untrusted data') as string,
    });
  });

  it('does not fix a file of the same name in another folder', async () => {
    const { select } = setup();
    await invoke('clawAI.reviewMyChanges');
    select('two');
    await invoke('clawAI.fixReviewFinding', 'src/auth.ts:4:missing owner check');
    expect(openFixRun).not.toHaveBeenCalled();
    expect(ui.fail).toHaveBeenCalledWith(
      'Select the folder that was reviewed, then send the finding again.',
    );
  });

  it('reads nothing in an untrusted workspace', async () => {
    const { execute, graphs } = setup();
    ui.trusted = false;
    await invoke('clawAI.reviewMyChanges');
    expect(execute).not.toHaveBeenCalled();
    expect(graphs).toEqual([]);
  });
});
