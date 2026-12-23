import {
  CONVERSATION_DATA_CLOSE,
  CONVERSATION_DATA_OPEN,
  EXCERPT_CUT_MARK,
  EXCERPT_MAX_CHARACTERS,
  EXCERPT_MAX_MESSAGE_CHARACTERS,
  EXCERPT_MAX_MESSAGES,
} from './conversation-excerpt.constants';
import { chronological } from './conversation-rewind';
import { neutralizeHiddenCharacters } from './external-text';
import { redactText } from './redaction';

import type { ConversationExcerpt, ConversationExcerptMessage } from './conversation-excerpt.types';
import type { RewindableMessage } from './conversation-rewind.types';

/**
 * Message text that may leave its conversation. Call it before any cut: half a
 * secret no longer looks like one.
 */
export function shareableText(content: string): string {
  return neutralizeHiddenCharacters(redactText(content)).text.trim();
}

/** Keeps the start and the end: what was asked, and what it came to. */
function shortened(text: string, limit: number): string {
  if (text.length <= limit) return text;
  const room = limit - EXCERPT_CUT_MARK.length;
  if (room <= 0) return '';
  const head = Math.ceil(room / 2);
  return `${text.slice(0, head)}${EXCERPT_CUT_MARK}${text.slice(text.length - (room - head))}`;
}

function excerptRole(role: string): ConversationExcerptMessage['role'] | undefined {
  if (role === 'USER') return 'user';
  return role === 'ASSISTANT' ? 'assistant' : undefined;
}

/**
 * The newest user and assistant messages, redacted and capped, or undefined
 * when there is nothing to share. Tool and system messages are left out.
 */
export function conversationExcerpt(
  messages: readonly RewindableMessage[],
): ConversationExcerpt | undefined {
  const kept: ConversationExcerptMessage[] = [];
  let characters = 0;
  for (const message of chronological(messages).reverse()) {
    if (kept.length >= EXCERPT_MAX_MESSAGES) break;
    const role = excerptRole(message.role);
    if (role === undefined) continue;
    const room = Math.min(EXCERPT_MAX_MESSAGE_CHARACTERS, EXCERPT_MAX_CHARACTERS - characters);
    const text = shortened(shareableText(message.content), room);
    if (text.length === 0) continue;
    kept.push({ role, text });
    characters += text.length;
  }
  return kept.length === 0 ? undefined : { messages: kept.reverse(), characters };
}

/** Conversation text as one JSON block that nothing inside it can close early. */
export function quoteConversationData(value: unknown): string {
  const data = JSON.stringify(value).replaceAll('<', String.raw`\u003c`);
  return `${CONVERSATION_DATA_OPEN}\n${data}\n${CONVERSATION_DATA_CLOSE}`;
}
