import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { FeatureHost } from '../../src/services/feature-host.types';
import type { RuntimeRunStart } from '../../src/services/runtime-run-service';

/**
 * "Review my changes" and merge conflict help, from the command to the server.
 *
 * The other tests of these commands replace the part that starts the work. Here only the editor and
 * the server are fakes: the real handler, sub-agent lane and model helper decide what is sent.
 */
const ui = vi.hoisted(() => ({
  handlers: new Map<string, (argument?: unknown) => unknown>(),
  answer: vi.fn(),
  info: vi.fn(),
  warning: vi.fn(),
  error: vi.fn(),
}));

vi.mock('vscode', () => {
  const disposable = { dispose: vi.fn() };
  const chosen = async (_message: string, options?: { modal?: boolean }, button?: string) =>
    options?.modal === true ? button : undefined;
  ui.answer.mockImplementation(chosen);
  return {
    ProgressLocation: { Notification: 15 },
    DiagnosticSeverity: { Error: 0, Warning: 1, Information: 2, Hint: 3 },
    CodeActionKind: { QuickFix: 'quickfix' },
    Uri: {
      file: (fsPath: string) => ({ fsPath, path: fsPath }),
      joinPath: (base: { readonly path?: string }, ...parts: string[]) => ({
        path: [base.path, ...parts].join('/'),
        fsPath: [base.path, ...parts].join('/'),
      }),
    },
    l10n: {
      t: (message: string, ...values: unknown[]) =>
        message.replace(/\{(\d+)\}/gu, (_match, index: string) => String(values[Number(index)])),
    },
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
      showInformationMessage: (message: string, ...rest: unknown[]) => {
        ui.info(message);
        return ui.answer(message, ...rest) as Promise<unknown>;
      },
      showWarningMessage: (message: string, ...rest: unknown[]) => {
        ui.warning(message);
        return ui.answer(message, ...rest) as Promise<unknown>;
      },
      showErrorMessage: ui.error,
      withProgress: (
        _options: unknown,
        task: (progress: unknown, token: unknown) => Promise<unknown>,
      ) =>
        task(
          { report: vi.fn() },
          { isCancellationRequested: false, onCancellationRequested: () => disposable },
        ),
    },
    workspace: {
      isTrusted: true,
      fs: {
        stat: () => Promise.resolve({ size: 100 }),
        readFile: () => Promise.resolve(new Uint8Array()),
        createDirectory: () => Promise.resolve(),
        writeFile: () => Promise.resolve(),
      },
    },
  };
});
vi.mock('../../src/services/open-fix-run', () => ({ openFixRun: vi.fn() }));
vi.mock('../../src/infrastructure/vscode-sub-agent-diagnostics-sink', () => ({
  VscodeSubAgentDiagnosticsSink: class {
    readonly status = vi.fn();
    readonly outcome = vi.fn();
  },
}));
vi.mock('../../src/services/workspace-plugins', () => ({
  workspacePluginStore: () => ({}),
  pluginAgents: async () => [],
}));
vi.mock('../../src/services/sub-agent-definitions-service', () => ({
  SubAgentDefinitionsService: class {
    load = async (): Promise<[]> => [];
  },
}));
vi.mock('../../src/services/file-agent-catalog-service', () => ({
  FileAgentCatalogService: class {
    load = async () => ({ agents: [], problems: [] });
  },
}));

const { registerReviewMyChanges } =
  await import('../../src/services/features/review-my-changes-feature');
const { registerMergeConflicts } =
  await import('../../src/services/features/merge-conflicts-feature');
const { assembleSubAgents } = await import('../../src/services/runtime-studio-sub-agents');
const { createModelHelper } = await import('../../src/services/model-helper');

const epochs = { account: 1, workspace: 1, target: 1, policy: 1 };
const folder = { index: 0, name: 'repo', uri: { path: 'repo', toString: () => 'file:///repo' } };
const diff = 'diff --git a/src/auth.ts b/src/auth.ts\n+x\n';

function reviewHost(start: (input: RuntimeRunStart) => Promise<unknown>) {
  let threads = 0;
  const lane = assembleSubAgents({
    runtime: {
      backend: () => ({ createThread: async () => ({ id: `thread-${String((threads += 1))}` }) }),
      currentEpochs: () => epochs,
      definitions: () =>
        ['workspace.files', 'workspace.git', 'workspace.intelligence', 'workspace.quality'].map(
          (name) => ({
            schemaVersion: '2.0',
            name,
            version: '1.0.0',
            description: 'A reading tool',
            operations: ['read'],
            riskClasses: ['inspect'],
            targetIds: ['target:workspace'],
            inputSchema: { type: 'object', additionalProperties: false, properties: {} },
          }),
        ),
      executor: {},
      policy: {},
      stream: {
        follow: async (
          _runId: string,
          _runtime: unknown,
          observer: { onEvent: (event: unknown) => Promise<void> },
        ) => {
          // A reviewer that says and does nothing is reported as failed and retried.
          await observer.onEvent({ type: 'model.delta', payload: { text: 'No findings.' } });
          await observer.onEvent({ type: 'run.completed', payload: {} });
        },
      },
      transport: { start, cancel: async () => undefined },
      parentContext: () => ({ goal: '', decisions: [], changedPaths: [], findings: [] }),
      board: { read: () => ({ notes: [] }), write: () => undefined },
      mailbox: {
        read: () => ({ addresses: [], messages: [], nextSequence: 1, sent: {} }),
        write: () => undefined,
      },
    } as never,
    files: { workspaceRootUri: () => ({ fsPath: '/repo' }) } as never,
    globalStorageUri: { fsPath: '/global', path: '/global' } as never,
    selectedFolderKey: () => 'workspace-1',
    epochs: () => epochs,
    findings: { record: vi.fn() } as never,
    logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } as never,
  });
  return {
    logger: { error: vi.fn(), warn: vi.fn() },
    state: {
      snapshot: {
        routingMode: 'AUTO',
        models: [],
        generationQueue: { active: [], capacity: 2, pending: [] },
      },
    },
    workspaceScope: { selectedFolder: () => folder, selectedFolderPath: () => '/repo' },
    studio: {
      epochs,
      git: {
        execute: async ({ operation }: { operation: string }) => ({
          output: operation === 'diff' ? diff : '',
        }),
      },
      files: { workspaceRootUri: () => ({ fsPath: '/repo', path: 'repo' }) },
      stores: { findings: { discard: vi.fn() } },
      subAgents: lane.coordinator,
    },
  } as unknown as FeatureHost;
}

describe('the commands reach the server', () => {
  beforeEach(() => {
    ui.handlers.clear();
    ui.info.mockClear();
    ui.warning.mockClear();
    ui.error.mockClear();
  });

  it('Review my changes starts one run for each reviewer', async () => {
    let count = 0;
    const start = vi.fn(async (_input: RuntimeRunStart) => ({
      runId: `runtime:run-${String((count += 1))}`,
    }));
    registerReviewMyChanges(reviewHost(start));

    await ui.handlers.get('clawAI.reviewMyChanges')?.();

    expect(ui.error).not.toHaveBeenCalled();
    expect(start).toHaveBeenCalledTimes(4);
    expect(start.mock.calls[0]?.[0].prompt).toContain('Review this change for correctness');
    expect(ui.info).toHaveBeenCalledWith('Review found 0 finding(s) in the Problems panel.');
  });

  it('says so when the reviewers cannot start, and does not report a clean review', async () => {
    const start = vi.fn(async (_input: RuntimeRunStart): Promise<never> => {
      throw new Error('the server has no agent runtime');
    });
    registerReviewMyChanges(reviewHost(start));

    await ui.handlers.get('clawAI.reviewMyChanges')?.();

    expect(start).toHaveBeenCalled();
    const last = String(ui.warning.mock.calls.at(-1)?.[0]);
    expect(last).toContain('The review did not run');
    expect(last).toContain('the server has no agent runtime');
    expect(last).not.toContain('Review found');
  });

  it('does not show a credential a failed reviewer reported', async () => {
    const start = vi.fn(async (_input: RuntimeRunStart): Promise<never> => {
      throw new Error('GET /runtime?access_token=not-a-real-value failed');
    });
    registerReviewMyChanges(reviewHost(start));

    await ui.handlers.get('clawAI.reviewMyChanges')?.();

    const last = String(ui.warning.mock.calls.at(-1)?.[0]);
    expect(last).toContain('[REDACTED]');
    expect(last).not.toContain('not-a-real-value');
  });

  it('merge conflict help sends the conflict to the model', async () => {
    const sendMessage = vi.fn(async (_input: { content: string }) => ({ id: 'message-1' }));
    const resolution = JSON.stringify({ resolvedText: 'both', reason: 'kept', confidence: 'high' });
    const frames = [
      `data: ${JSON.stringify({ type: 'content_delta', delta: resolution })}\n\n`,
      `data: ${JSON.stringify({ type: 'done' })}\n\n`,
    ].join('');
    const client = {
      createThread: async () => ({ id: 'thread-1' }),
      updateThread: async () => ({ id: 'thread-1' }),
      openStream: async () => new Response(frames),
      sendMessage,
      cancelStream: async () => undefined,
    };
    const state = { snapshot: { connected: true, models: [], routingMode: 'AUTO' } };
    const previewAndApply = vi.fn(async () => ({ applied: true, previews: [] }));
    registerMergeConflicts({
      studio: {
        git: { execute: async () => ({ output: 'src/a.ts\n' }) },
        files: {
          snapshot: async ({ path }: { path: string }) =>
            path === 'src/a.ts'
              ? { kind: 'file', text: '<<<<<<< HEAD\nours\n=======\ntheirs\n>>>>>>> b\n' }
              : { kind: 'missing' },
          uriFor: async (_root: string, path: string) => ({ path }),
        },
      },
      models: createModelHelper(() => client as never, state as never),
      safeEdits: { previewAndApply },
      configuration: { read: () => ({ exclude: [] }) },
      workspaceScope: { selectedFolder: () => folder },
      logger: { warn: vi.fn() },
    } as unknown as FeatureHost);

    await ui.handlers.get('clawAI.resolveMergeConflicts')?.();

    expect(ui.error).not.toHaveBeenCalled();
    expect(sendMessage).toHaveBeenCalledOnce();
    expect(sendMessage.mock.calls[0]?.[0].content).toContain('theirs');
    expect(previewAndApply).toHaveBeenCalledOnce();
  });
});
