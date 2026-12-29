import { KNOWLEDGE_PREAMBLE_INSTRUCTION } from '../sdk/knowledge-tool.constants';
import { SUGGESTED_NOTE_REQUEST } from '../services/project-memory-context.constants';

import type { ChatMessage } from '../backend/contracts';

/** A message as the panel shows it: only what a person should read, never internal scaffolding. */
export function publicHistoryMessage(message: ChatMessage) {
  return {
    content: message.content,
    createdAt:
      message.createdAt instanceof Date ? message.createdAt.toISOString() : message.createdAt,
    id: message.id,
    inputTokens: message.inputTokens,
    latencyMs: message.latencyMs,
    model: message.model,
    modelDisplayName: message.metadata?.modelDisplayName,
    outputTokens: message.outputTokens,
    provider: message.provider,
    role: message.role,
    status: message.status,
  };
}

const KNOWLEDGE_BLOCK = /^<repo-knowledge\b[^>]*>[\s\S]*?<\/repo-knowledge>\n/u;
const NOTES_BLOCK = /^<project-notes>[\s\S]*?<\/project-notes>\n\n/u;

function without(text: string, paragraph: string): string {
  return text.startsWith(`${paragraph}\n\n`) ? text.slice(paragraph.length + 2) : text;
}

/** Only the blocks a run writes at the very start are removed; the rest is left as typed. */
function typedWords(content: string): string {
  const task = without(content.replace(KNOWLEDGE_BLOCK, ''), KNOWLEDGE_PREAMBLE_INSTRUCTION);
  return without(task.replace(NOTES_BLOCK, ''), SUGGESTED_NOTE_REQUEST);
}

/**
 * A stored turn that is a tool request or a raw tool result. Only those two
 * exact shapes, and never what the person typed: an answer that is some other
 * JSON stays visible.
 */
function isToolTurn(message: ChatMessage): boolean {
  if (message.role === 'USER' || !message.content.startsWith('{')) return false;
  let value: unknown;
  try {
    value = JSON.parse(message.content);
  } catch {
    return false;
  }
  if (typeof value !== 'object' || value === null) return false;
  const request = 'kind' in value && value.kind === 'tool' && 'toolName' in value;
  const result = 'status' in value && 'structured' in value && 'modelText' in value;
  return request || result;
}

function timeOf(message: ChatMessage): number {
  const parsed = new Date(message.createdAt ?? 0).getTime();
  return Number.isNaN(parsed) ? 0 : parsed;
}

/**
 * The page the backend returns, newest first, as a transcript a person can read:
 * oldest first, without hidden or tool turns, and without the instructions
 * wrapped around what they typed.
 */
export function publicHistoryMessages(messages: readonly ChatMessage[]) {
  return messages
    .filter((message) => message.metadata?.transcriptHidden !== true && !isToolTurn(message))
    .reverse()
    .sort((left, right) => timeOf(left) - timeOf(right))
    .map((message) =>
      publicHistoryMessage(
        message.role === 'USER' ? { ...message, content: typedWords(message.content) } : message,
      ),
    );
}
