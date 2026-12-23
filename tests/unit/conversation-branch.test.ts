import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  branchThread: vi.fn(),
  fetchThreadLineage: vi.fn(),
  info: vi.fn(async (_message: string) => undefined),
  quickPick: vi.fn(),
  commands: new Map<string, () => Promise<void>>(),
}));

vi.mock('vscode', () => ({
  commands: {
    registerCommand: (id: string, handler: () => Promise<void>) => {
      mocks.commands.set(id, handler);
      return { dispose: () => undefined };
    },
  },
  env: { language: 'en' },
  l10n: {
    t: (message: string, ...values: string[]) =>
      message.replaceAll(/\{(\d)\}/gu, (_match, index: string) => values[Number(index)] ?? ''),
  },
  window: { showInformationMessage: mocks.info, showQuickPick: mocks.quickPick },
}));

vi.mock('../../src/backend/thread-branch-client', () => ({
  branchThread: mocks.branchThread,
  fetchThreadLineage: mocks.fetchThreadLineage,
}));

vi.mock('../../src/services/command-failure-notice', () => ({
  withFailureNotice: (run: () => Promise<void>) => run(),
}));

import {
  conversationBranchMessageSchema,
  threadLineageSchema,
} from '../../src/core/conversation-branch';
import {
  CONVERSATION_BRANCH_EXTRA_ID,
  ConversationBranchService,
} from '../../src/services/conversation-branch-service';
import { registerConversationBranch } from '../../src/services/features/conversation-branch-feature';

import type { FeatureHost } from '../../src/services/feature-host.types';
import type { ChatExtraHandler } from '../../src/webview/chat-extras.types';

function harness(options: { threadId?: string | undefined; messages?: unknown[] } = {}) {
  const account = { id: 'user-1' };
  const state = { snapshot: { user: account as { id: string } | undefined } };
  const revealThread = vi.fn(async (_id: string, _title: string) => 'session-2');
  const postExtra = vi.fn(async (_extra: string, _payload: unknown) => undefined);
  let handler: ChatExtraHandler = async () => undefined;
  const logger = { warn: vi.fn() };
  const host = {
    backend: () => ({
      remoteRequest: vi.fn(),
      listMessages: async () => options.messages ?? [],
    }),
    chatView: {
      activeThreadId: () => ('threadId' in options ? options.threadId : 'thread-1'),
      extras: {
        on: (_id: string, next: ChatExtraHandler) => {
          handler = next;
          return { dispose: () => undefined };
        },
      },
      postExtra,
      revealThread,
    },
    logger,
    state,
  } as unknown as FeatureHost;
  return {
    host,
    state,
    revealThread,
    postExtra,
    logger,
    call: (payload: unknown, reply = vi.fn(async (_payload: unknown) => undefined)) => {
      const result = handler(payload, { sessionId: 's', reply });
      return { reply, result };
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.commands.clear();
});

describe('conversation branch messages', () => {
  it('accepts exactly the three panel messages', () => {
    for (const message of [
      { type: 'branch', threadId: 't', messageId: 'm' },
      { type: 'links', threadId: 't' },
      { type: 'open', threadId: 't' },
    ]) {
      expect(conversationBranchMessageSchema.safeParse(message).success).toBe(true);
    }
  });

  it('refuses extra fields, empty ids, huge ids and unknown types', () => {
    for (const message of [
      { type: 'branch', threadId: 't', messageId: 'm', cut: 'BEFORE' },
      { type: 'branch', threadId: '', messageId: 'm' },
      { type: 'open', threadId: 'x'.repeat(256) },
      { type: 'delete', threadId: 't' },
      'branch',
      undefined,
    ]) {
      expect(conversationBranchMessageSchema.safeParse(message).success).toBe(false);
    }
  });

  it('reads a lineage and keeps what the server adds', () => {
    const parsed = threadLineageSchema.safeParse({
      threadId: 't2',
      parent: { id: 't1', title: null, createdAt: '2026-12-01T10:00:00Z', extra: 1 },
      parentDeleted: false,
      branches: [],
    });
    expect(parsed.success).toBe(true);
    expect(threadLineageSchema.safeParse({ threadId: 't2' }).success).toBe(false);
  });
});

describe('ConversationBranchService', () => {
  it('branches, opens the copy and tells the panels', async () => {
    const { host, revealThread, postExtra } = harness();
    mocks.branchThread.mockResolvedValue({ id: 'thread-2', title: 'Fix login' });
    await new ConversationBranchService(host).branch('thread-1', 'm-3');
    expect(mocks.branchThread).toHaveBeenCalledWith(expect.anything(), 'thread-1', 'm-3');
    expect(revealThread).toHaveBeenCalledWith('thread-2', 'Fix login');
    expect(postExtra).toHaveBeenCalledWith(CONVERSATION_BRANCH_EXTRA_ID, {
      type: 'branched',
      threadId: 'thread-1',
    });
    expect(mocks.info).toHaveBeenCalledWith(
      expect.stringContaining('original conversation is unchanged'),
    );
  });

  it('names an untitled branch', async () => {
    const { host, revealThread } = harness();
    mocks.branchThread.mockResolvedValue({ id: 'thread-2', title: null });
    await new ConversationBranchService(host).branch('thread-1', 'm-3');
    expect(revealThread).toHaveBeenCalledWith('thread-2', 'Untitled conversation');
  });

  it('makes one branch for a double click', async () => {
    const { host } = harness();
    let finish: (value: unknown) => void = () => undefined;
    mocks.branchThread.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const service = new ConversationBranchService(host);
    const first = service.branch('thread-1', 'm-3');
    await service.branch('thread-1', 'm-3');
    finish({ id: 'thread-2', title: 't' });
    await first;
    expect(mocks.branchThread).toHaveBeenCalledOnce();
  });

  it('shows another account nothing when the account changed during the copy', async () => {
    const { host, state, revealThread, postExtra } = harness();
    mocks.branchThread.mockImplementation(async () => {
      state.snapshot.user = { id: 'user-2' };
      return { id: 'thread-2', title: 't' };
    });
    await new ConversationBranchService(host).branch('thread-1', 'm-3');
    expect(revealThread).not.toHaveBeenCalled();
    expect(postExtra).not.toHaveBeenCalled();
  });

  it('lets a failed copy reach the caller and allows a new try', async () => {
    const { host } = harness();
    mocks.branchThread.mockRejectedValueOnce(new Error('daily limit'));
    const service = new ConversationBranchService(host);
    await expect(service.branch('thread-1', 'm-3')).rejects.toThrow('daily limit');
    mocks.branchThread.mockResolvedValueOnce({ id: 'thread-2', title: 't' });
    await service.branch('thread-1', 'm-3');
    expect(mocks.branchThread).toHaveBeenCalledTimes(2);
  });

  it('answers with both links, and opens only a conversation it listed', async () => {
    const { host, revealThread } = harness();
    mocks.fetchThreadLineage.mockResolvedValue({
      threadId: 'thread-2',
      parent: { id: 'thread-1', title: 'Original', createdAt: '2026-12-01T10:00:00Z' },
      parentDeleted: false,
      branches: [{ id: 'thread-3', title: null, createdAt: 'not a date' }],
    });
    const service = new ConversationBranchService(host);
    const links = await service.links('thread-2');
    expect(links.parent?.threadId).toBe('thread-1');
    expect(links.parent?.label).toContain('Original');
    expect(links.branches).toEqual([{ threadId: 'thread-3', label: 'Untitled conversation' }]);
    await service.open('thread-3');
    expect(revealThread).toHaveBeenCalledWith('thread-3', 'Untitled conversation');
    await expect(service.open('thread-99')).rejects.toThrow('no longer available');
  });

  it('says a deleted original is gone', async () => {
    const { host } = harness();
    mocks.fetchThreadLineage.mockResolvedValue({
      threadId: 'thread-2',
      parent: null,
      parentDeleted: true,
      branches: [],
    });
    const links = await new ConversationBranchService(host).links('thread-2');
    expect(links.parent).toBeUndefined();
    expect(links.parentDeleted).toBe(true);
  });

  it('tells the user when no conversation is open or it has no answers', async () => {
    const none = harness({ threadId: undefined });
    await new ConversationBranchService(none.host).pick();
    expect(mocks.info).toHaveBeenLastCalledWith('Open a conversation to branch first.');
    const empty = harness({
      messages: [{ id: 'u', role: 'USER', content: 'hi', createdAt: '2026-12-01T10:00:00Z' }],
    });
    await new ConversationBranchService(empty.host).pick();
    expect(mocks.info).toHaveBeenLastCalledWith('This conversation has no answers to branch from.');
    expect(mocks.quickPick).not.toHaveBeenCalled();
  });

  it('branches from the answer the user picks, newest first', async () => {
    const { host } = harness({
      messages: [
        { id: 'a1', role: 'ASSISTANT', content: 'first', createdAt: '2026-12-01T10:00:00Z' },
        { id: 'a2', role: 'ASSISTANT', content: 'second', createdAt: '2026-12-01T10:05:00Z' },
        { id: 'a3', role: 'ASSISTANT', content: '   ', createdAt: '2026-12-01T10:06:00Z' },
      ],
    });
    mocks.quickPick.mockImplementation(async (items: { label: string; messageId: string }[]) => {
      expect(items.map(({ label }) => label)).toEqual(['second', 'first']);
      return items[1];
    });
    mocks.branchThread.mockResolvedValue({ id: 'thread-2', title: 't' });
    await new ConversationBranchService(host).pick();
    expect(mocks.branchThread).toHaveBeenCalledWith(expect.anything(), 'thread-1', 'a1');
  });
});

describe('registerConversationBranch', () => {
  it('registers the command and the panel handler', () => {
    const { host } = harness();
    expect(registerConversationBranch(host)).toHaveLength(2);
    expect(mocks.commands.has('clawAI.branchConversation')).toBe(true);
  });

  it('rejects an invalid panel request before any work', async () => {
    const { host, call } = harness();
    registerConversationBranch(host);
    await expect(call({ type: 'branch', threadId: 't' }).result).rejects.toThrow('invalid request');
    expect(mocks.branchThread).not.toHaveBeenCalled();
  });

  it('answers a links request to the asking panel only', async () => {
    const { host, call } = harness();
    registerConversationBranch(host);
    mocks.fetchThreadLineage.mockResolvedValue({
      threadId: 'thread-1',
      parent: null,
      parentDeleted: false,
      branches: [],
    });
    const { reply, result } = call({ type: 'links', threadId: 'thread-1' });
    await result;
    expect(reply).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'links', threadId: 'thread-1' }),
    );
  });

  it('keeps the conversation usable when its links cannot be read', async () => {
    const { host, call, logger } = harness();
    registerConversationBranch(host);
    mocks.fetchThreadLineage.mockRejectedValue(new Error('offline'));
    const { reply, result } = call({ type: 'links', threadId: 'thread-1' });
    await expect(result).resolves.toBeUndefined();
    expect(reply).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledOnce();
  });

  it('branches on a panel request and refuses to open an unlisted conversation', async () => {
    const { host, call, revealThread } = harness();
    registerConversationBranch(host);
    mocks.branchThread.mockResolvedValue({ id: 'thread-2', title: 't' });
    await call({ type: 'branch', threadId: 'thread-1', messageId: 'm-1' }).result;
    expect(revealThread).toHaveBeenCalledWith('thread-2', 't');
    await expect(call({ type: 'open', threadId: 'thread-77' }).result).rejects.toThrow(
      'no longer available',
    );
  });
});
