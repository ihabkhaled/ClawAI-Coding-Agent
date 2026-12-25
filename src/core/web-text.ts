import {
  WEB_TEXT_CARRIED_SUMMARIES,
  WEB_TEXT_KEPT_IDS,
  WEB_TEXT_STORE_KEY,
} from './web-text.constants';

import type { WebTextStore } from './web-text.types';

/**
 * The conversations and runs whose context holds text from the web.
 *
 * A page can carry instructions, so once one is marked, every write and command
 * that follows from it is put to the user. A mark is never taken back: the text
 * stays in the conversation's history.
 */
class WebTextMemory {
  private ids = new Set<string>();
  private store: WebTextStore | undefined;
  private readonly held: string[] = [];
  private carried: readonly string[] = [];

  /** Where marks outlive the window. Without a store they last as long as it does. */
  use(store: WebTextStore | undefined): void {
    this.store = store;
    this.carried = [];
    const kept = store?.get(WEB_TEXT_STORE_KEY);
    this.ids = new Set(
      Array.isArray(kept) ? kept.filter((id): id is string => typeof id === 'string') : [],
    );
  }

  /** For hosts without a window: keeps the marks unless a store was already given. */
  useIfUnset(store: WebTextStore): void {
    if (this.store === undefined) this.use(store);
  }

  mark(...ids: readonly (string | undefined)[]): void {
    let added = false;
    for (const id of ids) {
      if (id === undefined || this.ids.has(id)) continue;
      this.ids.add(id);
      added = true;
    }
    if (!added) return;
    for (const oldest of this.ids) {
      if (this.ids.size <= WEB_TEXT_KEPT_IDS) break;
      this.ids.delete(oldest);
    }
    void this.store?.update(WEB_TEXT_STORE_KEY, [...this.ids]);
  }

  /**
   * Asks about writes in this conversation until released: for a history that
   * could not be read, which is no reason to mark it for good.
   */
  hold(id: string): () => void {
    this.held.push(id);
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.held.splice(this.held.indexOf(id), 1);
    };
  }

  /**
   * A summary made from a marked conversation. A new conversation that is sent
   * it takes the mark with it.
   */
  carry(text: string): void {
    const kept = text.trim();
    if (kept.length === 0) return;
    this.carried = [...this.carried, kept].slice(-WEB_TEXT_CARRIED_SUMMARIES);
  }

  /** Marks the conversation that this message is sent to, when it holds such a summary. */
  receive(threadId: string | undefined, message: string): void {
    if (this.carried.some((text) => message.includes(text))) this.mark(threadId);
  }

  holds(...ids: readonly (string | undefined)[]): boolean {
    return ids.some((id) => id !== undefined && (this.ids.has(id) || this.held.includes(id)));
  }
}

export const webText = new WebTextMemory();
