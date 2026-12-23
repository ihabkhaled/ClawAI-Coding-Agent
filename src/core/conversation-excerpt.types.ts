/** One message of an excerpt, already redacted and shortened. */
export interface ConversationExcerptMessage {
  readonly role: 'user' | 'assistant';
  readonly text: string;
}

/** The newest part of a conversation, small enough to send beside a question. */
export interface ConversationExcerpt {
  /** Oldest first. */
  readonly messages: readonly ConversationExcerptMessage[];
  /** Characters of message text in it, so the user can be told what is sent. */
  readonly characters: number;
}
