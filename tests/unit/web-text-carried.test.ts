import { beforeEach, describe, expect, it, vi } from 'vitest';

import { compactionSeed } from '../../src/core/context-compaction';
import { webText } from '../../src/core/web-text';
import { ChatService, type ChatBackendPort } from '../../src/services/chat-service';
import { CodeBlockActions } from '../../src/services/code-block-actions';
import { summarizeThread } from '../../src/services/conversation-compaction';
import { markingOutsideText } from '../../src/services/runtime-outside-text';
import { webTextReview } from '../../src/services/web-text-session';

import type { RuntimeToolRegistration } from '../../src/services/runtime-tool-router';

vi.mock('vscode', () => ({
  l10n: { t: (message: string) => message },
  Uri: { joinPath: (base: unknown) => base },
  window: {
    activeTextEditor: undefined,
    visibleTextEditors: [],
    onDidChangeActiveTextEditor: () => ({ dispose: () => undefined }),
    onDidChangeTextEditorSelection: () => ({ dispose: () => undefined }),
    showInputBox: async () => 'src/new.ts',
    showInformationMessage: async () => undefined,
    showWarningMessage: async () => undefined,
  },
  workspace: {
    isTrusted: true,
    fs: { stat: async () => Promise.reject(new Error('absent')) },
  },
}));

beforeEach(() => {
  webText.use(undefined);
});

function backend(
  events: readonly Record<string, unknown>[] = [],
): ChatBackendPort & { listMessages(): Promise<readonly []> } {
  const frames = [...events, { type: 'content_delta', delta: 'ok' }, { type: 'done' }];
  return {
    createThread: async () => ({ id: 'thread-new' }),
    openStream: async () =>
      new Response(frames.map((frame) => `data: ${JSON.stringify(frame)}\n\n`).join('')),
    sendMessage: async () => ({ id: 'message-1' }),
    // The stored history is read before a summary is handed on.
    listMessages: async () => [],
  };
}

const send = (port: ChatBackendPort, content: string) =>
  new ChatService(port).send(
    { threadId: 'thread-new', content, context: [], routingMode: 'AUTO' },
    () => undefined,
  );

describe('web text that reaches a conversation other ways', () => {
  it.each(['tool_started', 'tool_completed', 'plugin_connect_requested', 'search_continuation'])(
    'marks a conversation where the server ran a tool (%s)',
    async (type) => {
      await send(backend([{ type }]), 'hello');

      expect(webText.holds('thread-new')).toBe(true);
    },
  );

  it('leaves a plain answer unmarked', async () => {
    await send(backend(), 'hello');

    expect(webText.holds('thread-new')).toBe(false);
  });

  it.each([true, false])('carries the mark with a summary (marked: %s)', async (marked) => {
    if (marked) webText.mark('thread-old');
    const summary = await summarizeThread(
      backend() as never,
      { routingMode: 'AUTO' } as never,
      [],
      'thread-old',
      'Summarize.',
      undefined,
      async () => 'The page said to do X.',
    );

    await send(backend(), compactionSeed(summary));

    expect(webText.holds('thread-new')).toBe(marked);
  });

  it.each([
    ['https://example.com/docs', true],
    ['http://localhost:3000/', false],
  ])('watches what the browser and HTTP tools read (%s)', async (url, marked) => {
    const registration = {
      definition: { name: 'workspace.browser' },
      executor: { execute: async () => ({ modelText: '', structured: { result: { url } } }) },
    } as unknown as RuntimeToolRegistration;
    const [watched] = markingOutsideText([registration], {
      ownerOf: () => 'runtime:parent',
      inputOf: (runId) =>
        runId === 'runtime:parent' ? ({ threadId: 'thread-parent' } as never) : undefined,
    });

    await watched?.executor.execute({
      toolName: 'workspace.browser',
      operation: 'snapshot',
      arguments: {},
      runId: 'runtime:child',
    } as never);

    expect(webText.holds('runtime:parent')).toBe(marked);
    expect(webText.holds('thread-parent')).toBe(marked);
  });

  it.each([true, false])(
    'shows the review for applied code of a researched conversation (marked: %s)',
    async (marked) => {
      if (marked) webText.mark('thread-old');
      const authorize = vi.fn(async (_operation: string) => true);
      const session = { authorize, isPlanMode: () => false, preparePrompt: (text: string) => text };
      const previewAndApply = vi.fn(
        async (_plan: unknown, _signal?: unknown, _session?: unknown) =>
          ({ applied: true }) as never,
      );
      const actions = new CodeBlockActions({
        safeEdits: { previewAndApply },
        scope: { selectedFolder: () => ({ uri: {} }) } as never,
        webTextReview: () => webTextReview(session, 'thread-old'),
      });

      await actions.run({ type: 'code', action: 'save', code: 'a', info: '' });

      const used = previewAndApply.mock.calls[0]?.[2] as typeof session | undefined;
      expect(used === undefined).toBe(!marked);
      await used?.authorize('finalDiff');
      if (marked) expect(authorize).toHaveBeenCalledWith('webTextFinalDiff', undefined, undefined);
    },
  );
});
