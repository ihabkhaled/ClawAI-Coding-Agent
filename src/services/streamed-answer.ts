import * as vscode from 'vscode';

import { ChatService } from './chat-service';

import type { ChatBackendPort, ChatSendInput } from './chat-service';
import type { OneAnswer } from './runtime-one-answer.types';

/**
 * The model's answer to one message, read from the thread's stream.
 *
 * `POST /chat-messages` returns the stored QUESTION, never the reply. Reading its
 * `content` as the answer handed the instruction back as if the model had said it.
 */
export async function streamedAnswer(
  backend: ChatBackendPort,
  request: Omit<ChatSendInput, 'context' | 'threadId'> & { readonly threadId: string },
  signal?: AbortSignal,
  onRuntime?: OneAnswer,
): Promise<string> {
  const answered = await onRuntime?.(request, signal);
  if (answered !== undefined) return answered;
  const result = await new ChatService(backend).send(
    { ...request, context: [] },
    () => undefined,
    signal,
  );
  if (result.content.trim().length === 0) {
    throw new Error(vscode.l10n.t('The model returned an empty answer.'));
  }
  return result.content;
}
