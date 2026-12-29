import { describe, expect, it } from 'vitest';

import {
  KNOWLEDGE_PREAMBLE_CLOSE,
  KNOWLEDGE_PREAMBLE_INSTRUCTION,
  KNOWLEDGE_PREAMBLE_OPEN,
} from '../../src/sdk/knowledge-tool.constants';
import { SUGGESTED_NOTE_REQUEST } from '../../src/services/project-memory-context.constants';
import {
  publicHistoryMessage,
  publicHistoryMessages,
} from '../../src/webview/chat-history-message';

import type { ChatMessage } from '../../src/backend/contracts';

function message(
  overrides: Partial<ChatMessage> & Pick<ChatMessage, 'id' | 'role' | 'content'>,
): ChatMessage {
  return { threadId: 'thread-1', ...overrides };
}

describe('publicHistoryMessage', () => {
  it('forwards the persisted model label without exposing unrelated metadata', () => {
    expect(
      publicHistoryMessage({
        id: 'message-1',
        threadId: 'thread-1',
        role: 'USER',
        content: 'Inspect the workspace',
        metadata: {
          modelDisplayName: 'Kimi K2.7 Code',
          privateValue: 'do-not-forward',
        },
      }),
    ).toEqual({
      content: 'Inspect the workspace',
      createdAt: undefined,
      id: 'message-1',
      inputTokens: undefined,
      latencyMs: undefined,
      model: undefined,
      modelDisplayName: 'Kimi K2.7 Code',
      outputTokens: undefined,
      provider: undefined,
      role: 'USER',
      status: undefined,
    });
  });
});

describe('publicHistoryMessages', () => {
  it('keeps a plain assistant answer and drops the tool result JSON', () => {
    const shown = '`.nvmrc` pins Node 26.15.1.';
    const history = [
      message({ id: 'answer', role: 'ASSISTANT', content: shown }),
      message({
        id: 'tool-result',
        role: 'ASSISTANT',
        content:
          '{"status":"succeeded","structured":{"path":".nvmrc"},"modelText":null,"error":null}',
      }),
    ];

    expect(publicHistoryMessages(history).map((publicMessage) => publicMessage.content)).toEqual([
      shown,
    ]);
  });

  it('drops a tool request turn', () => {
    const history = [
      message({
        id: 'tool-request',
        role: 'ASSISTANT',
        content:
          '{"kind":"tool","toolName":"workspace.files","toolVersion":"2.0.0","operation":"read","arguments":{},"targetId":"target:workspace"}',
      }),
    ];

    expect(publicHistoryMessages(history)).toEqual([]);
  });

  it('shows only the typed words of a user message carrying the run preamble', () => {
    const typed = 'Fix the history order.';
    const prompt = [
      [
        KNOWLEDGE_PREAMBLE_OPEN,
        'CLAUDE.md: ClawAI (215 lines)',
        KNOWLEDGE_PREAMBLE_CLOSE,
        KNOWLEDGE_PREAMBLE_INSTRUCTION,
      ].join('\n'),
      '<project-notes>\nNotes.\n- one\n</project-notes>',
      SUGGESTED_NOTE_REQUEST,
      typed,
    ].join('\n\n');

    const [publicMessage] = publicHistoryMessages([
      message({ id: 'user-1', role: 'USER', content: prompt }),
    ]);

    expect(publicMessage?.content).toBe(typed);
  });

  it('leaves a plain user message unchanged', () => {
    const [publicMessage] = publicHistoryMessages([
      message({
        id: 'user-2',
        role: 'USER',
        content: '  two spaces kept here\n\nand a blank line  ',
      }),
    ]);

    expect(publicMessage?.content).toBe('  two spaces kept here\n\nand a blank line  ');
  });

  it('hides a message marked transcriptHidden', () => {
    const hidden = message({ id: 'hidden', role: 'USER', content: 'internal instruction' });
    const history = [
      { ...hidden, metadata: { transcriptHidden: true } },
      message({ id: 'kept', role: 'USER', content: 'visible question' }),
    ];

    expect(publicHistoryMessages(history).map((publicMessage) => publicMessage.id)).toEqual([
      'kept',
    ]);
  });

  it('returns the oldest message first, whatever order the page arrived in', () => {
    const history = [
      message({
        id: 'newest',
        role: 'ASSISTANT',
        content: 'third',
        createdAt: '2026-01-01T00:00:03.000Z',
      }),
      message({
        id: 'oldest',
        role: 'USER',
        content: 'first',
        createdAt: '2026-01-01T00:00:01.000Z',
      }),
      message({
        id: 'middle',
        role: 'ASSISTANT',
        content: 'second',
        createdAt: '2026-01-01T00:00:02.000Z',
      }),
    ];

    expect(publicHistoryMessages(history).map((publicMessage) => publicMessage.id)).toEqual([
      'oldest',
      'middle',
      'newest',
    ]);
  });

  it('shows an answer that only contains JSON inside prose', () => {
    const answer = 'The result was {"status":"succeeded"} and that is all.';
    const [publicMessage] = publicHistoryMessages([
      message({ id: 'prose', role: 'ASSISTANT', content: answer }),
    ]);

    expect(publicMessage?.content).toBe(answer);
  });

  it('shows an answer that is some other JSON document', () => {
    const answer = '{"status":"ok","error":null}';
    const [publicMessage] = publicHistoryMessages([
      message({ id: 'other-json', role: 'ASSISTANT', content: answer }),
    ]);

    expect(publicMessage?.content).toBe(answer);
  });
});
