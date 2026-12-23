import { redactText } from '../core/redaction';

import { withoutHidden } from './knowledge-sanitize';
import {
  MEMORY_SUGGESTION_ALLOWED_SOURCE,
  PROJECT_MEMORY_MAX_TEXT_CHARS,
} from './project-memory.constants';

import type { MemorySuggestionInput, MemorySuggestionResult } from './project-memory.types';

/**
 * The checks every note passes, suggested or written by hand.
 *
 * Hidden and bidirectional characters are removed first, so the text the user
 * is shown is the whole text that would be saved. A secret-shaped note is
 * refused, not masked and kept.
 */
export function checkMemoryNoteText(raw: string, zeroRetention: boolean): MemorySuggestionResult {
  if (zeroRetention) {
    return { accepted: false, reason: 'zero-retention' };
  }
  const text = withoutHidden(raw).trim();
  if (text.length === 0) {
    return { accepted: false, reason: 'empty' };
  }
  if (text.length > PROJECT_MEMORY_MAX_TEXT_CHARS) {
    return { accepted: false, reason: 'too-long' };
  }
  if (redactText(text) !== text) {
    return { accepted: false, reason: 'secret-shaped' };
  }
  return { accepted: true, text };
}

/**
 * Decides whether a candidate note may ever be shown to the user to accept.
 *
 * This is the only door for a suggestion: passing through here only earns the
 * right to be offered to the user, never to be saved outright.
 *
 * - **Source.** Only the agent's own final answer may originate a
 *   suggestion. A tool result, a fetched web page or a pull request can
 *   contain text shaped like "remember X"; treating that as a suggestion
 *   would let anything the agent reads write to project memory on its own
 *   (memory poisoning), so every other source is refused regardless of what
 *   the text says.
 * - **Zero data retention.** A note is a durable record; while retention is
 *   off for the run, no suggestion is made at all, not even to be held in
 *   memory for the rest of the session.
 * - **Shape.** Empty or over-length text is refused before anyone reads it.
 * - **Secrets.** `redactText` masks every credential shape this codebase
 *   knows; a suggestion that changes under that pass is a secret and is
 *   refused, not redacted and kept, so a credential never reaches the
 *   accept/reject surface even in masked form.
 */
export function evaluateMemorySuggestion(input: MemorySuggestionInput): MemorySuggestionResult {
  if (input.source !== MEMORY_SUGGESTION_ALLOWED_SOURCE) {
    return { accepted: false, reason: 'not-final-answer' };
  }
  return checkMemoryNoteText(input.text, input.zeroRetention);
}
