import { z } from 'zod';

import type { ContextMeterMessage, ContextMeterPanel } from './context-meter-message.types';

const categorySchema = z.enum(['systemPrompt', 'tools', 'history', 'attachments', 'other']);
const stateSchema = z.enum(['ok', 'tight', 'over', 'unknown']);

const contextMeterMessageSchema = z.object({
  type: z.literal('contextMeter'),
  threadId: z.string().min(1).max(200),
  state: stateSchema,
  usedTokens: z.number().int().min(0),
  totalTokens: z.number().int().min(0).nullable(),
  percent: z.number().int().min(0).max(100).nullable(),
  offerCompaction: z.boolean(),
  breakdown: z
    .array(z.object({ category: categorySchema, tokens: z.number().int().min(0) }))
    .max(16),
});

/** The message that reports the meter to the panel, or nothing when it is malformed. */
export function toContextMeterMessage(
  update: Omit<ContextMeterMessage, 'type'>,
): ContextMeterMessage | null {
  const parsed = contextMeterMessageSchema.safeParse({ type: 'contextMeter', ...update });
  return parsed.success ? parsed.data : null;
}

/**
 * Posts the meter to every open panel that holds this conversation.
 *
 * False when the update is malformed or no open panel holds this
 * conversation, matching `postCompactionOfferTo`'s contract so a caller can
 * treat both the same way.
 */
export async function postContextMeterTo(
  panels: readonly ContextMeterPanel[],
  update: Omit<ContextMeterMessage, 'type'>,
): Promise<boolean> {
  const message = toContextMeterMessage(update);
  if (message === null) return false;
  const holders = panels.filter((panel) => panel.descriptor.threadId === message.threadId);
  const results = await Promise.all(
    holders.map((panel) => panel.target.webview.postMessage(message)),
  );
  return results.some(Boolean);
}
