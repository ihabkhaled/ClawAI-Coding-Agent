import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  codeRun: vi.fn(async (_request: unknown): Promise<void> => undefined),
  registerCommand: vi.fn((_id: string, _run: () => unknown) => ({ dispose: () => undefined })),
  setPinned: vi.fn(
    async (_host: unknown, _threadId: string, _pinned: boolean): Promise<void> => undefined,
  ),
  showWarningMessage: vi.fn(),
}));

vi.mock('vscode', () => ({
  commands: { registerCommand: mocks.registerCommand },
  env: { language: 'en' },
  l10n: { t: (message: string) => message },
  window: { showWarningMessage: mocks.showWarningMessage },
}));
vi.mock('../../src/services/command-failure-notice', () => ({
  withFailureNotice: async (run: () => Promise<void>) => {
    await run();
  },
}));
vi.mock('../../src/services/code-block-actions', () => ({
  CodeBlockActions: class {
    run = mocks.codeRun;
    dispose = (): void => undefined;
  },
}));
vi.mock('../../src/services/conversation-pin', () => ({
  conversationTitle: (thread?: { title?: string }) => thread?.title ?? 'Untitled conversation',
  pickConversationToPin: vi.fn(),
  setConversationPinned: mocks.setPinned,
}));

import { registerChatNavigation } from '../../src/services/features/chat-navigation-feature';
import { ChatExtraRouter } from '../../src/webview/chat-extras';

import type { FeatureHost } from '../../src/services/feature-host.types';

const saved = new Map<string, unknown>();

function harness(overrides: { connected?: boolean; messages?: readonly unknown[] } = {}) {
  const extras = new ChatExtraRouter();
  const postExtra = vi.fn(async (_extra: string, _payload: unknown): Promise<void> => undefined);
  const revealThread = vi.fn(async (_id: string, _title: string) => 'session-1');
  const host = {
    context: {
      globalState: {
        get: (key: string) => saved.get(key),
        update: (key: string, value: unknown) => {
          saved.set(key, value);
          return Promise.resolve();
        },
      },
    },
    backend: () => ({ listMessages: async () => overrides.messages ?? [] }),
    chatView: { extras, holdsThread: () => false, postExtra, revealThread },
    safeEdits: {},
    state: {
      snapshot: {
        backendUrl: 'https://example.test',
        connected: overrides.connected ?? true,
        user: { id: 'user-1' },
        history: [
          { id: 't1', title: 'First', isPinned: true },
          { id: 't2', title: 'Second' },
          { id: 't3', title: 'Hidden', isPinned: true, isArchived: true },
        ],
      },
      subscribe: () => () => undefined,
    },
    workspaceScope: {},
  } as unknown as FeatureHost;
  registerChatNavigation(host);
  const post = vi.fn(async (_message: unknown) => true);
  const send = (payload: unknown) =>
    extras.handle({ type: 'extra', extra: 'chat-navigation', payload }, 'panel-1', post);
  return { post, postExtra, revealThread, send };
}

beforeEach(() => {
  saved.clear();
  for (const mock of Object.values(mocks)) mock.mockClear();
});

describe('registerChatNavigation', () => {
  it('answers a sync with the pinned conversations and no bookmarks', async () => {
    const { post, send } = harness();
    await send({ type: 'sync' });
    expect(post.mock.calls[0]?.[0]).toMatchObject({
      extra: 'chat-navigation',
      payload: { type: 'bookmarks', pinned: ['t1'], items: [] },
    });
  });

  it('bookmarks an answer of a known conversation and sends the list again', async () => {
    const { postExtra, send } = harness();
    await send({ type: 'bookmark', threadId: 't1', messageId: 'm1', bookmarked: true });
    const [, payload] = postExtra.mock.calls[0] ?? [];
    expect(payload).toMatchObject({
      type: 'bookmarks',
      items: [{ messageId: 'm1', threadId: 't1', title: 'First' }],
    });
  });

  it('refuses a bookmark for a conversation this window does not know', async () => {
    const { postExtra, send } = harness();
    await expect(
      send({ type: 'bookmark', threadId: 'strange', messageId: 'm1', bookmarked: true }),
    ).rejects.toThrow('That ClawAI conversation is no longer available.');
    expect(postExtra).not.toHaveBeenCalled();
  });

  it('warns instead of storing when nobody is signed in', async () => {
    const { send } = harness({ connected: false });
    await send({ type: 'bookmark', threadId: 't1', messageId: 'm1', bookmarked: true });
    expect(mocks.showWarningMessage).toHaveBeenCalledTimes(1);
    expect(saved.size).toBe(0);
  });

  it('removes a bookmark', async () => {
    const { postExtra, send } = harness();
    await send({ type: 'bookmark', threadId: 't1', messageId: 'm1', bookmarked: true });
    await send({ type: 'bookmark', threadId: 't1', messageId: 'm1', bookmarked: false });
    expect(postExtra.mock.calls.at(-1)?.[1]).toMatchObject({ items: [] });
  });

  it('opens a bookmark and tells the panel where to scroll', async () => {
    const { postExtra, revealThread, send } = harness();
    await send({ type: 'bookmark', threadId: 't2', messageId: 'm9', bookmarked: true });
    await send({ type: 'openBookmark', threadId: 't2', messageId: 'm9' });
    expect(revealThread).toHaveBeenCalledWith('t2', 'Second');
    expect(postExtra.mock.calls.at(-1)?.[1]).toEqual({
      type: 'jump',
      messageId: 'm9',
      threadId: 't2',
    });
  });

  it('opens nothing that was never bookmarked', async () => {
    const { revealThread, send } = harness();
    await send({ type: 'openBookmark', threadId: 't2', messageId: 'm9' });
    expect(revealThread).not.toHaveBeenCalled();
  });

  it('finds the saved message of a finished answer, newest first among equals', async () => {
    const { post, send } = harness({
      messages: [
        { id: 'a-old', role: 'ASSISTANT', content: 'Done.', createdAt: '2026-01-01T00:00:00Z' },
        { id: 'a-new', role: 'ASSISTANT', content: ' Done. ', createdAt: '2026-01-02T00:00:00Z' },
        { id: 'u-1', role: 'USER', content: 'Done.', createdAt: '2026-01-03T00:00:00Z' },
      ],
    });
    await send({ type: 'identify', threadId: 't1', requestId: 'r1', text: 'Done.' });
    expect(post.mock.calls[0]?.[0]).toMatchObject({
      payload: { type: 'identified', messageId: 'a-new', requestId: 'r1' },
    });
  });

  it('says so when no saved message matches', async () => {
    const { post, send } = harness();
    await send({ type: 'identify', threadId: 't1', requestId: 'r1', text: 'Nothing like it' });
    expect(post.mock.calls[0]?.[0]).toMatchObject({ payload: { messageId: null } });
  });

  it('pins and unpins through the server path', async () => {
    const { send } = harness();
    await send({ type: 'pin', threadId: 't2', pinned: true });
    expect(mocks.setPinned.mock.calls[0]?.slice(1)).toEqual(['t2', true]);
  });

  it('hands code block actions on without reading the code', async () => {
    const { send } = harness();
    const request = { type: 'code', action: 'apply', code: 'a = 1', info: 'py' };
    await send(request);
    expect(mocks.codeRun).toHaveBeenCalledWith(request);
  });

  it('ignores a malformed or widened message', async () => {
    const { post, postExtra, send } = harness();
    await send({ type: 'code', action: 'run', code: 'rm -rf /', info: '' });
    await send({ type: 'pin', threadId: 't1', pinned: true, force: true });
    await send('sync');
    expect(mocks.codeRun).not.toHaveBeenCalled();
    expect(mocks.setPinned).not.toHaveBeenCalled();
    expect(post).not.toHaveBeenCalled();
    expect(postExtra).not.toHaveBeenCalled();
  });

  it('registers the palette command', () => {
    harness();
    expect(mocks.registerCommand.mock.calls.map(([id]) => id)).toContain('clawAI.pinConversation');
  });
});
