import { beforeEach, describe, expect, it, vi } from 'vitest';

const setting = vi.hoisted(() => {
  const state = { value: undefined as unknown, workspace: undefined as unknown };
  return state;
});

vi.mock('vscode', () => ({
  l10n: { t: (message: string) => message },
  workspace: {
    getConfiguration: () => ({
      inspect: () => ({ globalValue: setting.value, workspaceValue: setting.workspace }),
    }),
  },
}));

import { runsResearch } from '../../src/core/runtime/runtime-chat-route';
import { runtimeProtocolFallback } from '../../src/core/runtime/runtime-negotiation';
import { PromptExecutionService } from '../../src/services/prompt-execution-service';
import { chatCarriers, runtimeChatEnabled } from '../../src/services/runtime-chat';
import { testRuntimeConfiguration } from '../helpers/runtime-configuration';

import type { RuntimeStudioInput } from '../../src/services/runtime-studio.types';

interface Options {
  readonly enabled?: boolean;
  readonly oldServer?: boolean;
  readonly threadId?: string;
  readonly fail?: Error;
  readonly rules?: () => Promise<string>;
}

function harness(options: Options = {}) {
  const lease = { accept: vi.fn(), rollback: vi.fn(async () => undefined), fileIds: ['file-1'] };
  const execute = vi.fn(async (input: RuntimeStudioInput) => {
    if (options.fail !== undefined) throw options.fail;
    const base = {
      schemaVersion: '2.0',
      runId: 'runtime:chat-0001',
      epochs: {},
      visibility: 'user',
    };
    input.onEvent({ ...base, type: 'model.delta', payload: { text: 'V2 answer' } } as never);
    input.onEvent({ ...base, type: 'run.completed', payload: {} } as never);
  });
  const legacySend = vi.fn(async () => ({ content: 'V1 answer' }));
  const createThread = vi.fn(async () => 'thread-new');
  const enqueue = vi.fn(
    async (
      _id: string,
      _kind: string,
      _prompt: string,
      action: (signal: AbortSignal) => Promise<void>,
      _options: { concurrencyKey: string },
    ) => action(new AbortController().signal),
  );
  const info = vi.fn();
  const postResult = vi.fn(async () => undefined);
  const releaseRequest = vi.fn();
  const forgetRequest = vi.fn();
  const recordThread = vi.fn();
  const session = {
    authorize: vi.fn(async () => true),
    isPlanMode: () => false,
    preparePrompt: (content: string) => content,
  };
  const service = new PromptExecutionService({
    activateThread: vi.fn(),
    assertAdmission: vi.fn(),
    attachments: { acquire: vi.fn(async () => lease) },
    backend: vi.fn(),
    captureAdmission: () => ({ session: Promise.resolve(session), threadId: options.threadId }),
    chat: { send: legacySend, createThread },
    collect: vi.fn(async () => ({
      files: [],
      receipt: { excluded: [], included: [], totalBytes: 0, truncated: false },
    })),
    configuration: { read: testRuntimeConfiguration },
    conversations: {
      forgetRequest,
      prepare: vi.fn(async () => 'session-1'),
      recordThread,
      threadForRequest: vi.fn(async () => options.threadId),
    },
    generations: { enqueue },
    projectRules: options.rules ?? (async () => 'Always add tests.'),
    runtimeChat: {
      enabled: () => options.enabled ?? true,
      logger: { info, warn: vi.fn(), error: vi.fn() },
      studio: { execute },
    },
    state: {
      snapshot: {
        models: [],
        workspaceReadiness: undefined,
        runtime: {
          protocolSelection:
            options.oldServer === true
              ? runtimeProtocolFallback('unsupported-version')
              : {
                  mode: 'runtime-v2',
                  version: '2.0',
                  descriptor: { startFields: { chatTurn: true } },
                },
          capabilityManifest: { targets: [{ capabilities: ['workspace.files'] }] },
        },
      },
      update: vi.fn(),
    },
    view: () => ({ postEvent: vi.fn(async () => undefined), postResult, releaseRequest }),
  } as never);
  return {
    createThread,
    enqueue,
    execute,
    forgetRequest,
    info,
    lease,
    legacySend,
    postResult,
    recordThread,
    releaseRequest,
    service,
  };
}

const plain = { content: 'What is a monad?', contextMode: 'none' as const, requestId: 'request-1' };

describe('research is only ever sent with a read-only run', () => {
  const state = (startFields: Record<string, boolean>) =>
    ({
      snapshot: {
        runtime: { protocolSelection: { mode: 'runtime-v2', descriptor: { startFields } } },
      },
    }) as never;
  const offered = { research: true, readOnly: true, emptyReadOnlyCatalog: true };
  const turn = { content: 'q', selection: {}, researchMode: 'SEARCH' } as never;
  const nothing = { files: [], receipt: {} } as never;

  it('sends it with a read-only run', () => {
    expect(chatCarriers(state(offered), turn, nothing)).toMatchObject({
      researchMode: 'SEARCH',
      readOnly: true,
    });
  });

  it('never sends it with a run that may write', () => {
    const writing = { ...(turn as object), writes: true } as never;
    expect(chatCarriers(state(offered), writing, nothing)).not.toHaveProperty('researchMode');
  });

  it('counts a server that cannot mark a run read-only as one that runs no research', () => {
    expect(runsResearch({ research: true, emptyReadOnlyCatalog: true })).toBe(false);
    expect(runsResearch(offered)).toBe(true);
  });
});

describe('the user setting', () => {
  beforeEach(() => {
    setting.value = undefined;
    setting.workspace = undefined;
  });

  it('is off by default and for a value that is not a boolean', () => {
    expect(runtimeChatEnabled()).toBe(false);
    setting.value = 'yes';
    expect(runtimeChatEnabled()).toBe(false);
  });

  it('is on only when the user turned it on, never because a repository did', () => {
    setting.workspace = true;
    expect(runtimeChatEnabled()).toBe(false);
    setting.value = true;
    expect(runtimeChatEnabled()).toBe(true);
  });
});

describe('panel chat through Runtime V2', () => {
  it('sends a plain turn as one read-only run and shows its answer', async () => {
    const subject = harness();
    await subject.service.send(plain);

    expect(subject.legacySend).not.toHaveBeenCalled();
    expect(subject.execute).toHaveBeenCalledOnce();
    expect(subject.execute.mock.calls[0]?.[0]).toMatchObject({
      prompt: 'What is a monad?',
      readOnly: true,
      requestId: 'request-1',
      threadId: 'thread-new',
    });
    expect(subject.recordThread).toHaveBeenCalledWith('request-1', 'thread-new');
    expect(subject.postResult).toHaveBeenCalledWith({ content: 'V2 answer' }, 'request-1');
  });

  it('keys a turn without a conversation by its request, so it waits for no other conversation', async () => {
    const subject = harness();
    await subject.service.send(plain);
    expect(subject.enqueue.mock.calls[0]?.[4]).toMatchObject({
      concurrencyKey: 'runtime:v2:request-1',
    });
  });

  it('continues the open conversation instead of starting another', async () => {
    const subject = harness({ threadId: 'thread-open' });
    await subject.service.send(plain);
    expect(subject.createThread).not.toHaveBeenCalled();
    expect(subject.execute.mock.calls[0]?.[0]).toMatchObject({ threadId: 'thread-open' });
  });

  it('carries attachments, and rolls them back when the run cannot start', async () => {
    const attachments = [{ sizeBytes: 3 }] as never;
    const good = harness();
    await good.service.send({ ...plain, attachments });
    expect(good.execute.mock.calls[0]?.[0]).toMatchObject({ fileIds: ['file-1'] });
    expect(good.lease.accept).toHaveBeenCalledOnce();

    const bad = harness({ fail: new Error('refused') });
    await expect(bad.service.send({ ...plain, attachments })).rejects.toThrow('refused');
    expect(bad.lease.rollback).toHaveBeenCalledOnce();
    // Never sent twice: the server may already have billed the first one.
    expect(bad.legacySend).not.toHaveBeenCalled();
  });

  it('uses the older path without a word when the setting is off', async () => {
    const subject = harness({ enabled: false });
    await subject.service.send(plain);
    expect(subject.legacySend).toHaveBeenCalledOnce();
    expect(subject.execute).not.toHaveBeenCalled();
    expect(subject.info).not.toHaveBeenCalled();
  });

  it.each([
    ['context-mode', { ...plain, contextMode: 'file' as const }, {}],
    ['research-mode', { ...plain, researchMode: 'SEARCH' as const }, {}],
    ['old-server', plain, { oldServer: true }],
    ['prompt-too-long', { ...plain, content: 'a'.repeat(40_000) }, {}],
  ])('falls back and logs why: %s', async (reason, input, options) => {
    const subject = harness(options);
    await subject.service.send(input);
    expect(subject.legacySend).toHaveBeenCalledOnce();
    expect(subject.execute).not.toHaveBeenCalled();
    expect(subject.info).toHaveBeenCalledWith(
      'Chat kept on the older engine',
      expect.objectContaining({ reason, requestId: 'request-1' }),
    );
  });

  it('never writes the question into the log', async () => {
    const subject = harness({ oldServer: true });
    await subject.service.send(plain);
    expect(JSON.stringify(subject.info.mock.calls)).not.toContain('monad');
  });
});

describe('read-only workflows through Runtime V2', () => {
  it('sends the same analysis prompt, with the project rules, as a read-only run', async () => {
    const subject = harness();
    await subject.service.runReadOnly('review', 'none', 'Find regressions');
    const sent = subject.execute.mock.calls[0]?.[0];
    expect(sent?.readOnly).toBe(true);
    expect(sent?.prompt).toContain('User request: Find regressions');
    expect(sent?.prompt).toContain('Project rules:\nAlways add tests.');
    expect(subject.legacySend).not.toHaveBeenCalled();
  });

  it('keeps today’s commands on the older path, because each one picks a context', async () => {
    const subject = harness();
    await subject.service.runReadOnly('review', 'selection', 'Find regressions');
    expect(subject.legacySend).toHaveBeenCalledOnce();
    expect(subject.execute).not.toHaveBeenCalled();
  });

  it('releases the conversation when the prompt cannot be built', async () => {
    const subject = harness({
      rules: async () => {
        throw new Error('rules unreadable');
      },
    });
    await expect(subject.service.runReadOnly('review', 'none', 'x')).rejects.toThrow(
      'rules unreadable',
    );
    expect(subject.forgetRequest).toHaveBeenCalledOnce();
    expect(subject.releaseRequest).toHaveBeenCalledOnce();
  });
});

describe('a plain question is marked as a chat turn', () => {
  const state = (startFields: Record<string, boolean>) =>
    ({
      snapshot: {
        runtime: { protocolSelection: { mode: 'runtime-v2', descriptor: { startFields } } },
      },
    }) as never;
  const offered = { readOnly: true, chatTurn: true };
  const turn = { content: 'make me a PDF', selection: {} } as never;
  const nothing = { files: [], receipt: {} } as never;

  it('asks the server for what chat does: apps, files and media', () => {
    expect(chatCarriers(state(offered), turn, nothing)).toMatchObject({
      chatTurn: true,
      readOnly: true,
    });
  });

  it('asks for a permission card only where one can be shown and the server can ask', () => {
    const cards = { ...offered, approvalCards: true };
    const panel = { ...(turn as object), cards: true } as never;
    expect(chatCarriers(state(cards), panel, nothing)).toMatchObject({ approvalCards: true });
    expect(chatCarriers(state(cards), turn, nothing)).not.toHaveProperty('approvalCards');
    expect(chatCarriers(state(offered), panel, nothing)).not.toHaveProperty('approvalCards');
    const writing = { ...(panel as object), writes: true } as never;
    expect(chatCarriers(state(cards), writing, nothing)).not.toHaveProperty('approvalCards');
  });

  it('never marks a run that may write', () => {
    const writing = { ...(turn as object), writes: true } as never;
    expect(chatCarriers(state(offered), writing, nothing)).not.toHaveProperty('chatTurn');
  });
});
