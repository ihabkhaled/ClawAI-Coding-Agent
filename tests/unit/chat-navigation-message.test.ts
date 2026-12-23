import { describe, expect, it } from 'vitest';

import { parseChatNavigationRequest } from '../../src/core/chat-navigation-message';
import {
  CHAT_NAVIGATION_MAX_ANSWER_LENGTH,
  CODE_BLOCK_MAX_INFO_LENGTH,
  CODE_BLOCK_MAX_LENGTH,
} from '../../src/core/chat-navigation.constants';

describe('parseChatNavigationRequest', () => {
  it('accepts each request the panel sends', () => {
    expect(parseChatNavigationRequest({ type: 'sync' })).toEqual({ type: 'sync' });
    expect(parseChatNavigationRequest({ type: 'pin', threadId: 't1', pinned: true })).toEqual({
      type: 'pin',
      threadId: 't1',
      pinned: true,
    });
    expect(
      parseChatNavigationRequest({
        type: 'bookmark',
        threadId: 't1',
        messageId: 'm1',
        bookmarked: false,
      }),
    ).toMatchObject({ type: 'bookmark', bookmarked: false });
    expect(
      parseChatNavigationRequest({
        type: 'identify',
        threadId: 't1',
        requestId: 'nav-1',
        text: 'hi',
      }),
    ).toMatchObject({ type: 'identify' });
    expect(
      parseChatNavigationRequest({ type: 'openBookmark', threadId: 't1', messageId: 'm1' }),
    ).toMatchObject({
      type: 'openBookmark',
    });
    expect(
      parseChatNavigationRequest({ type: 'code', action: 'apply', code: 'a', info: 'ts' }),
    ).toMatchObject({ type: 'code', action: 'apply' });
  });

  it('refuses anything that is not an object with a known type', () => {
    for (const bad of [
      undefined,
      null,
      'sync',
      7,
      [],
      {},
      { type: 'delete' },
      { type: 'sync', extra: 1 },
    ]) {
      expect(parseChatNavigationRequest(bad)).toBeUndefined();
    }
  });

  it('refuses a missing, blank or oversized id', () => {
    expect(parseChatNavigationRequest({ type: 'pin', pinned: true })).toBeUndefined();
    expect(
      parseChatNavigationRequest({ type: 'pin', threadId: '   ', pinned: true }),
    ).toBeUndefined();
    expect(
      parseChatNavigationRequest({ type: 'pin', threadId: 'x'.repeat(201), pinned: true }),
    ).toBeUndefined();
    expect(
      parseChatNavigationRequest({ type: 'pin', threadId: 't1', pinned: 'yes' }),
    ).toBeUndefined();
  });

  it('refuses an unknown code action and an unknown extra field', () => {
    expect(
      parseChatNavigationRequest({ type: 'code', action: 'run', code: 'a', info: '' }),
    ).toBeUndefined();
    expect(
      parseChatNavigationRequest({
        type: 'code',
        action: 'open',
        code: 'a',
        info: '',
        path: '../x',
      }),
    ).toBeUndefined();
  });

  it('refuses empty and oversized code and answers', () => {
    expect(
      parseChatNavigationRequest({ type: 'code', action: 'save', code: '', info: '' }),
    ).toBeUndefined();
    expect(
      parseChatNavigationRequest({
        type: 'code',
        action: 'save',
        code: 'a'.repeat(CODE_BLOCK_MAX_LENGTH + 1),
        info: '',
      }),
    ).toBeUndefined();
    expect(
      parseChatNavigationRequest({
        type: 'code',
        action: 'save',
        code: 'a',
        info: 'i'.repeat(CODE_BLOCK_MAX_INFO_LENGTH + 1),
      }),
    ).toBeUndefined();
    expect(
      parseChatNavigationRequest({
        type: 'identify',
        threadId: 't',
        requestId: 'r',
        text: 'a'.repeat(CHAT_NAVIGATION_MAX_ANSWER_LENGTH + 1),
      }),
    ).toBeUndefined();
  });
});
