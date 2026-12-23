import { beforeEach, describe, expect, it, vi } from 'vitest';

const editor = vi.hoisted(() => {
  class Uri {
    constructor(
      readonly scheme: string,
      readonly path: string,
    ) {}
    static from(parts: { scheme: string; path: string }): Uri {
      return new Uri(parts.scheme, parts.path);
    }
  }
  const state = {
    Uri,
    commands: new Map<string, (argument?: unknown) => Promise<void>>(),
    trusted: true,
    provider: undefined as { provideTextDocumentContent(): string } | undefined,
    activeTextEditor: undefined as unknown,
    info: vi.fn(async () => undefined),
    warning: vi.fn(async (): Promise<string | undefined> => undefined),
    input: vi.fn(async (): Promise<string | undefined> => undefined),
  };
  return state;
});

vi.mock('vscode', () => ({
  Uri: editor.Uri,
  CommentMode: { Editing: 0, Preview: 1 },
  EventEmitter: class {
    event = vi.fn();
    fire = vi.fn();
    dispose = vi.fn();
  },
  l10n: { t: (message: string) => message },
  commands: {
    registerCommand: (id: string, run: (argument?: unknown) => Promise<void>) => {
      editor.commands.set(id, run);
      return { dispose: vi.fn() };
    },
  },
  comments: { createCommentController: () => ({ dispose: vi.fn() }) },
  window: {
    get activeTextEditor() {
      return editor.activeTextEditor;
    },
    showErrorMessage: vi.fn(async () => undefined),
    showInformationMessage: editor.info,
    showInputBox: editor.input,
    showTextDocument: vi.fn(async () => undefined),
    showWarningMessage: editor.warning,
  },
  workspace: {
    get isTrusted() {
      return editor.trusted;
    },
    openTextDocument: vi.fn(async () => ({})),
    registerTextDocumentContentProvider: (
      _scheme: string,
      provider: { provideTextDocumentContent(): string },
    ) => {
      editor.provider = provider;
      return { dispose: vi.fn() };
    },
  },
}));

const { registerPlanComments } = await import('../../src/services/features/plan-comments-feature');

import type { FeatureHost } from '../../src/services/feature-host.types';

const PLAN = '# Plan\n1. Add the route';

interface RecordedRun {
  readonly content: string;
  readonly permissionMode: string;
  readonly threadId: string | undefined;
}

function register() {
  const modes = { agentMode: 'AUTO', permissionMode: 'AUTO_EDIT' };
  const messages = [
    { id: 'm2', role: 'ASSISTANT', content: PLAN, createdAt: '2026-12-23T10:00:01.000Z' },
    { id: 'm1', role: 'USER', content: 'plan it', createdAt: '2026-12-23T10:00:00.000Z' },
  ];
  const runs: RecordedRun[] = [];
  const coordinator = {
    cancel: vi.fn(async () => undefined),
    captureAdmission: (threadId?: string) => ({ threadId }),
    openChat: vi.fn(async () => 'session-1'),
    runAgent: async (input: { content: string; admission: { threadId?: string } }) => {
      runs.push({
        content: input.content,
        permissionMode: modes.permissionMode,
        threadId: input.admission.threadId,
      });
    },
    sessionControls: {
      selectAgentMode: async (mode: string) => {
        modes.agentMode = mode;
      },
      selectPermissionMode: async (mode: string) => {
        modes.permissionMode = mode;
        return true;
      },
    },
  };
  const host = {
    backend: () => ({ listMessages: async () => messages }),
    chatView: { activeThreadId: () => 'thread-1', holdsThread: () => true },
    configuration: { read: () => ({ ...modes }) },
    coordinator,
    state: { snapshot: { user: { id: 'user-1' } } },
  };
  registerPlanComments(host as unknown as FeatureHost);
  return { coordinator, messages, modes, runs };
}

function run(id: string, argument?: unknown): Promise<void> {
  const command = editor.commands.get(id);
  if (command === undefined) throw new Error(`${id} is not registered`);
  return command(argument);
}

function reply(text: string, scheme = 'clawai-plan') {
  const line = { line: 1 };
  return {
    text,
    thread: {
      uri: new editor.Uri(scheme, '/ClawAI Plan.md'),
      range: { start: line, end: line },
      comments: [] as unknown[],
      dispose: vi.fn(),
    },
  };
}

function cursorOnLine(line: number, scheme = 'clawai-plan'): void {
  editor.activeTextEditor = {
    document: { uri: new editor.Uri(scheme, '/ClawAI Plan.md') },
    selection: { active: { line } },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  editor.commands.clear();
  editor.trusted = true;
  editor.activeTextEditor = undefined;
});

describe('commenting on a plan before it runs', () => {
  it('opens the newest answer read-only and locks the agent', async () => {
    const { modes } = register();
    await run('clawAI.openPlanForComments');
    expect(editor.provider?.provideTextDocumentContent()).toBe(PLAN);
    expect(modes).toEqual({ agentMode: 'PLAN', permissionMode: 'PLAN' });
  });

  it('returns a comment to the same conversation while the agent is still read-only', async () => {
    const { messages, runs } = register();
    await run('clawAI.openPlanForComments');
    const typed = reply('Reuse the router');
    await run('clawAI.addPlanComment', typed);
    expect(typed.thread.comments).toHaveLength(1);
    messages.push({
      id: 'm3',
      role: 'ASSISTANT',
      content: '# Plan\n1. Reuse the router',
      createdAt: '2026-12-23T10:00:02.000Z',
    });

    await run('clawAI.sendPlanComments');

    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ permissionMode: 'PLAN', threadId: 'thread-1' });
    expect(runs[0]?.content).toContain('1. Line 2: Reuse the router');
    expect(typed.thread.dispose).toHaveBeenCalled();
    expect(editor.provider?.provideTextDocumentContent()).toBe('# Plan\n1. Reuse the router');
  });

  it('starts the work only after the modal is confirmed, in the mode the user had', async () => {
    const { runs } = register();
    await run('clawAI.openPlanForComments');
    await run('clawAI.approvePlan');
    expect(runs).toEqual([]);

    editor.warning.mockResolvedValueOnce('Approve and start');
    await run('clawAI.approvePlan');
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ permissionMode: 'AUTO_EDIT', threadId: 'thread-1' });
  });

  it('does not approve over a comment that was not sent, until it is deleted', async () => {
    const { runs } = register();
    await run('clawAI.openPlanForComments');
    const typed = reply('Wait');
    await run('clawAI.addPlanComment', typed);
    await run('clawAI.approvePlan');
    expect(editor.warning).toHaveBeenCalledWith(
      'Send or delete your comments before you approve the plan.',
    );
    await run('clawAI.deletePlanComment', typed.thread);
    editor.warning.mockResolvedValueOnce('Approve and start');
    await run('clawAI.approvePlan');
    expect(runs).toHaveLength(1);
  });

  it('edits the line under the cursor, and changes nothing when the box is dismissed', async () => {
    register();
    await run('clawAI.openPlanForComments');
    cursorOnLine(1);
    await run('clawAI.editPlanLine');
    expect(editor.provider?.provideTextDocumentContent()).toBe(PLAN);
    editor.input.mockResolvedValueOnce('1. Reuse the router');
    await run('clawAI.editPlanLine');
    expect(editor.provider?.provideTextDocumentContent()).toBe('# Plan\n1. Reuse the router');
  });

  it('ignores a comment or a line of any other document, and a malformed argument', async () => {
    register();
    await run('clawAI.openPlanForComments');
    const foreign = reply('Reuse', 'file');
    await run('clawAI.addPlanComment', foreign);
    await run('clawAI.addPlanComment', { text: 1 });
    await run('clawAI.addPlanComment');
    await run('clawAI.deletePlanComment', foreign.thread);
    expect(foreign.thread.comments).toEqual([]);
    expect(foreign.thread.dispose).not.toHaveBeenCalled();
    cursorOnLine(1, 'file');
    await run('clawAI.editPlanLine');
    expect(editor.input).not.toHaveBeenCalled();
  });

  it('does nothing in an untrusted workspace', async () => {
    const { modes, runs } = register();
    editor.trusted = false;
    for (const id of editor.commands.keys()) await run(id);
    expect(runs).toEqual([]);
    expect(modes).toEqual({ agentMode: 'AUTO', permissionMode: 'AUTO_EDIT' });
    expect(editor.provider?.provideTextDocumentContent()).toBe('');
  });
});
