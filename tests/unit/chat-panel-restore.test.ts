import { describe, expect, it, vi } from 'vitest';

import { savedThreadId, whenConnected } from '../../src/webview/chat-panel-restore';

describe('a chat tab brought back after a reload', () => {
  it('reads the conversation it was on, and nothing it cannot trust', () => {
    expect(savedThreadId({ threadId: 'thread-1', themeMode: 'dark' })).toBe('thread-1');
    expect(savedThreadId(undefined)).toBeUndefined();
    expect(savedThreadId({ threadId: 7 })).toBeUndefined();
    expect(savedThreadId({ threadId: 'x'.repeat(101) })).toBeUndefined();
  });

  it('opens it once the window is signed in, and only once', () => {
    const listeners: ((snapshot: { connected: boolean }) => void)[] = [];
    const stop = vi.fn();
    const state = {
      snapshot: { connected: false },
      subscribe: (listener: (snapshot: { connected: boolean }) => void) => {
        listeners.push(listener);
        return stop;
      },
    };
    const open = vi.fn();

    whenConnected(state as never, open);
    listeners[0]?.({ connected: false });
    expect(open).not.toHaveBeenCalled();
    listeners[0]?.({ connected: true });
    listeners[0]?.({ connected: true });

    expect(open).toHaveBeenCalledTimes(1);
    expect(stop).toHaveBeenCalledTimes(1);
  });
});
