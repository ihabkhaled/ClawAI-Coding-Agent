import { z } from 'zod';

import type { ExtensionState } from '../core/extension-state';

interface RestorePanelPorts {
  readonly state: Pick<ExtensionState, 'snapshot' | 'subscribe'>;
  adopt(threadId: string | undefined): Promise<string>;
  rename(sessionId: string, threadId: string): Promise<void>;
  open(input: { sessionId: string; threadId: string }): Promise<void>;
}

/** What a chat tab keeps across a window reload. The webview wrote it, so it is checked here. */
const savedPanelSchema = z.object({ threadId: z.string().min(1).max(100) });

/** The conversation a restored tab was on, or undefined for an empty one. */
export function savedThreadId(state: unknown): string | undefined {
  const parsed = savedPanelSchema.safeParse(state);
  return parsed.success ? parsed.data.threadId : undefined;
}

/** Puts a restored tab back on its conversation, once that can be read. */
export async function restoreChatPanel(
  panel: { onDidDispose(listener: () => void): unknown },
  saved: unknown,
  ports: RestorePanelPorts,
): Promise<void> {
  const threadId = savedThreadId(saved);
  const sessionId = await ports.adopt(threadId);
  if (threadId === undefined) return;
  const stop = whenConnected(ports.state, () => {
    // Signing in can clear every tab's conversation, so it is named again before it is read.
    void ports.rename(sessionId, threadId).then(() => ports.open({ sessionId, threadId }));
  });
  panel.onDidDispose(stop);
}

/**
 * Runs `open` once the window is signed in, now or later. Tabs are restored before the connection
 * is back, and a conversation cannot be read without it.
 */
export function whenConnected(
  state: Pick<ExtensionState, 'snapshot' | 'subscribe'>,
  open: () => void,
): () => void {
  if (state.snapshot.connected) {
    open();
    return () => undefined;
  }
  let done = false;
  const stop = state.subscribe((snapshot) => {
    if (done || !snapshot.connected) return;
    done = true;
    stop();
    open();
  });
  return stop;
}
