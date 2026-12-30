import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { beforeEach, describe, expect, it, vi } from 'vitest';

const ui = vi.hoisted(() => ({
  opened: [] as unknown[],
  warned: [] as string[],
  openFile: vi.fn(),
}));

vi.mock('vscode', () => ({
  l10n: { t: (message: string) => message },
  env: { openExternal: (uri: unknown) => Promise.resolve(ui.opened.push(uri)) },
  window: { showWarningMessage: (text: string) => Promise.resolve(ui.warned.push(text)) },
}));
vi.mock('../../src/services/answer-file-open', () => ({ openAnswerFile: ui.openFile }));

import { answerAttachments, liveAnswerId } from '../../src/core/answer-attachments';
import { ANSWER_ATTACHMENTS_MAX_SOURCES } from '../../src/core/answer-attachments.constants';
import { registerAnswerAttachments } from '../../src/services/features/answer-attachments-feature';
import { answerAttachmentsExtra } from '../../src/webview/extras/answer-attachments-extra';

import type { FeatureHost } from '../../src/services/feature-host.types';
import type { ChatExtraHandler } from '../../src/webview/chat-extras.types';

const answer = (metadata: unknown, patch = {}) => ({
  id: 'm1',
  role: 'ASSISTANT',
  content: 'Done [1].',
  metadata,
  ...patch,
});

describe('answerAttachments', () => {
  it('keeps only safe web sources, each number once', () => {
    const [entry] = answerAttachments([
      answer({
        citations: [
          { index: 1, title: null, url: 'https://example.com/a' },
          { index: 1, title: 'again', url: 'https://example.com/b' },
          { index: 2, title: 'bad', url: 'javascript:alert(1)' },
          { index: 3, title: 'file', url: 'file:///etc/passwd' },
          'junk',
        ],
      }),
    ]);

    expect(entry?.sources).toEqual([
      { index: 1, title: 'example.com', url: 'https://example.com/a', host: 'example.com' },
    ]);
  });

  it('lists a made file and the media, and refuses an id that could change a path', () => {
    const [entry] = answerAttachments([
      answer({
        type: 'file_generation',
        generationId: 'job-1',
        mediaGenerations: [
          { kind: 'image', id: 'img-1' },
          { kind: 'video', id: '../../x' },
          { kind: 'other', id: 'o' },
        ],
      }),
    ]);

    expect(entry?.files).toEqual([
      { kind: 'file', id: 'job-1' },
      { kind: 'image', id: 'img-1' },
    ]);
  });

  it('reads a single media answer', () => {
    const [entry] = answerAttachments([answer({ type: 'audio_generation', generationId: 'a1' })]);

    expect(entry?.files).toEqual([{ kind: 'audio', id: 'a1' }]);
  });

  it('says nothing for a user turn, a bare answer or hostile metadata', () => {
    expect(
      answerAttachments([
        answer({ citations: [{ index: 1, url: 'https://a.test' }] }, { role: 'USER' }),
        answer(null),
        answer({ citations: 'x', mediaGenerations: 5 }),
      ]),
    ).toEqual([]);
  });

  it('caps a very long source list', () => {
    const citations = Array.from({ length: 500 }, (_, index) => ({
      index: index + 1,
      url: 'https://a.test',
    }));

    expect(answerAttachments([answer({ citations })])[0]?.sources).toHaveLength(
      ANSWER_ATTACHMENTS_MAX_SOURCES,
    );
  });

  it('matches a finished answer only by its own words', () => {
    const messages = [answer({}, { id: 'new' })];

    expect(liveAnswerId(messages, 'Looking it up. Done [1].')).toBe('new');
    expect(liveAnswerId(messages, 'It failed.')).toBeUndefined();
    expect(liveAnswerId([], 'Done')).toBeUndefined();
  });
});

describe('the host side', () => {
  const listMessages = vi.fn();
  const replies: unknown[] = [];
  let handler: ChatExtraHandler;
  const send = async (payload: unknown): Promise<void> => {
    await handler(payload, {
      sessionId: 's',
      reply: (message: unknown) => Promise.resolve(void replies.push(message)),
    });
  };

  beforeEach(() => {
    replies.length = 0;
    listMessages.mockReset();
    ui.openFile.mockReset();
    registerAnswerAttachments({
      backend: () => ({ listMessages }),
      chatView: { extras: { on: (_: string, given: ChatExtraHandler) => (handler = given) } },
    } as unknown as FeatureHost);
  });

  it('replies with what the conversation holds and names the finished answer', async () => {
    listMessages.mockResolvedValue([
      answer({ citations: [{ index: 1, url: 'https://a.test/x' }] }),
    ]);

    await send({ threadId: 't1', answer: 'Done [1].' });

    expect(listMessages).toHaveBeenCalledWith('t1', 100);
    expect(replies[0]).toMatchObject({ live: 'm1', entries: [{ messageId: 'm1' }] });
  });

  it('adds nothing when the conversation cannot be read', async () => {
    listMessages.mockRejectedValue(new Error('offline'));

    await send({ threadId: 't1' });

    expect(replies).toEqual([{ entries: [] }]);
  });

  it('opens a file only for a well-formed request', async () => {
    await send({ action: 'open', kind: 'image', id: 'img-1' });
    await send({ action: 'run', kind: 'image', id: 'img-1' });
    await send({ action: 'open', kind: 'image', id: '../secret' });
    await send({ threadId: '../x' });

    expect(ui.openFile).toHaveBeenCalledOnce();
    expect(listMessages).not.toHaveBeenCalled();
  });
});

describe('the panel side', () => {
  const script = readFileSync(
    join(__dirname, '..', '..', 'media', 'extras', 'answer-attachments.js'),
    'utf8',
  );

  it('never writes markup or a link address', () => {
    expect(script).not.toMatch(/innerHTML|insertAdjacentHTML|\.href\s*=|\beval\(/u);
  });

  it('gives every label the markup carries', () => {
    const markup = answerAttachmentsExtra.markup?.((message) => message) ?? '';

    for (const name of ['sources', 'file', 'image', 'audio', 'video', 'open', 'save']) {
      expect(markup).toContain(`data-${name}=`);
    }
  });
});
