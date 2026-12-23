import type { ExtensionSnapshot } from '../core/extension-state';
import type { ChatMarkupTranslator } from './chat-markup.types';

/** What the host side of an extra may do with the panel that sent a message. */
export interface ChatExtraReply {
  readonly sessionId: string;
  /** Posts `{ type: 'extra', extra: <id>, payload }` back to that panel only. */
  reply(payload: unknown): Promise<void>;
}

/**
 * One self-contained piece of the chat panel.
 *
 * The browser side is `media/extras/<id>.js` and `media/extras/<id>.css`,
 * loaded after `chat.js` under the same nonce and content security policy. It
 * talks to the host only through `window.clawExtras`.
 */
export interface ChatExtra {
  readonly id: string;
  /** Static, already-escaped markup placed above the composer. Hidden until its script shows it. */
  markup?(translated: ChatMarkupTranslator): string;
  /** The payload pushed on every state change; `undefined` pushes nothing. */
  payload?(snapshot: ExtensionSnapshot): unknown;
}

/** The host handler for an extra's own messages. It must validate `payload` with zod. */
export type ChatExtraHandler = (payload: unknown, panel: ChatExtraReply) => Promise<void>;
