import { describe, expect, it } from 'vitest';

import {
  bookmarksOf,
  isSameBookmark,
  parseChatBookmarks,
  withBookmark,
  withoutBookmark,
} from '../../src/core/chat-bookmarks';
import {
  CHAT_BOOKMARKS_STATE_KEY,
  MAX_CHAT_BOOKMARKS,
} from '../../src/core/chat-navigation.constants';
import { ChatBookmarkStore } from '../../src/services/chat-bookmark-store';

const mark = (messageId: string, threadId = 't1', createdAt = 1) => ({
  createdAt,
  messageId,
  threadId,
});

function memory(initial?: unknown) {
  const values = new Map<string, unknown>(
    initial === undefined ? [] : [[CHAT_BOOKMARKS_STATE_KEY, initial]],
  );
  return {
    values,
    get(key: string): unknown {
      return values.get(key);
    },
    update(key: string, value: unknown): Promise<void> {
      values.set(key, value);
      return Promise.resolve();
    },
  };
}

describe('parseChatBookmarks', () => {
  it('reads what was stored', () => {
    expect(parseChatBookmarks({ a: [mark('m1')] })).toEqual({ a: [mark('m1')] });
  });

  it('starts empty from anything it cannot read', () => {
    for (const bad of [
      undefined,
      null,
      'x',
      4,
      [],
      { a: 'x' },
      { a: [{ threadId: 't' }] },
      { a: [{ ...mark('m'), text: 'secret' }] },
    ]) {
      expect(parseChatBookmarks(bad)).toEqual({});
    }
  });
});

describe('bookmark list changes', () => {
  it('puts the newest first and never lists one answer twice', () => {
    const first = withBookmark({}, 'a', mark('m1'));
    const second = withBookmark(first ?? {}, 'a', mark('m2'));
    const again = withBookmark(second ?? {}, 'a', mark('m1', 't1', 9));
    expect(bookmarksOf(again ?? {}, 'a').map(({ messageId }) => messageId)).toEqual(['m1', 'm2']);
  });

  it('keeps the same message id in another conversation apart', () => {
    expect(isSameBookmark(mark('m1', 't1'), mark('m1', 't2'))).toBe(false);
    expect(isSameBookmark(mark('m1', 't1'), mark('m1', 't1', 5))).toBe(true);
  });

  it('refuses a bookmark when the account list is full, but still lets one be moved to the front', () => {
    const full = {
      a: Array.from({ length: MAX_CHAT_BOOKMARKS }, (_, index) => mark(`m${String(index)}`)),
    };
    expect(withBookmark(full, 'a', mark('new'))).toBeUndefined();
    expect(withBookmark(full, 'a', mark('m5'))).toBeDefined();
  });

  it('removes one answer and leaves other accounts alone', () => {
    const record = { a: [mark('m1'), mark('m2')], b: [mark('m1')] };
    const next = withoutBookmark(record, 'a', mark('m1'));
    expect(bookmarksOf(next, 'a').map(({ messageId }) => messageId)).toEqual(['m2']);
    expect(bookmarksOf(next, 'b')).toHaveLength(1);
  });

  it('does not read an account name as an object property', () => {
    expect(bookmarksOf({}, '__proto__')).toEqual([]);
    expect(bookmarksOf({}, 'constructor')).toEqual([]);
  });
});

describe('ChatBookmarkStore', () => {
  it('keeps one account list apart from another', async () => {
    const store = memory();
    let account: string | undefined = 'one';
    const bookmarks = new ChatBookmarkStore(store, () => account);
    expect(await bookmarks.add(mark('m1'))).toBe(true);
    account = 'two';
    expect(bookmarks.list()).toEqual([]);
    account = 'one';
    expect(bookmarks.list()).toEqual([mark('m1')]);
  });

  it('does nothing while nobody is signed in', async () => {
    const store = memory();
    const bookmarks = new ChatBookmarkStore(store, () => undefined);
    expect(await bookmarks.add(mark('m1'))).toBe(false);
    await bookmarks.remove(mark('m1'));
    expect(bookmarks.list()).toEqual([]);
    expect(store.values.size).toBe(0);
  });

  it('stores ids and times only', async () => {
    const store = memory();
    await new ChatBookmarkStore(store, () => 'one').add(mark('m1'));
    expect(JSON.stringify([...store.values.values()])).not.toMatch(/content|text|title/u);
  });

  it('removes an answer', async () => {
    const bookmarks = new ChatBookmarkStore(memory(), () => 'one');
    await bookmarks.add(mark('m1'));
    await bookmarks.remove(mark('m1'));
    expect(bookmarks.list()).toEqual([]);
  });

  it('ignores damaged stored data', () => {
    expect(new ChatBookmarkStore(memory({ one: 'broken' }) as never, () => 'one').list()).toEqual(
      [],
    );
  });
});
