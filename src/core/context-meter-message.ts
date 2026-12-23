import { z } from 'zod';

import { isRouterSelectedMode } from './configuration';
import { contextBudget } from './context-budget';
import { contextBreakdown, contextMeter } from './context-meter';
import { MAX_METER_THREAD_ID_LENGTH } from './context-meter.constants';
import { selectedModelCapacity } from './model-catalog';

import type {
  ContextMeterMeasureRequest,
  ContextMeterReadingMessage,
  ContextMeterRequest,
  ContextMeterWindowMessage,
} from './context-meter-message.types';
import type { ExtensionSnapshot } from './extension-state';

/** The part of the state that decides which window the next request uses. */
type ModelChoice = Pick<ExtensionSnapshot, 'routingMode' | 'selectedModel' | 'models'>;

const threadIdSchema = z.string().min(1).max(MAX_METER_THREAD_ID_LENGTH);
const countSchema = z.number().int().min(0);

const requestSchema = z.discriminatedUnion('type', [
  z
    .object({
      type: z.literal('measure'),
      threadId: threadIdSchema.nullable(),
      usedTokens: countSchema,
      messageBytes: countSchema,
      answerBytes: countSchema,
    })
    .strict(),
  z.object({ type: z.literal('compact'), threadId: threadIdSchema }).strict(),
]);

/** What the panel asked for, or nothing when the message is malformed. */
export function parseContextMeterRequest(payload: unknown): ContextMeterRequest | undefined {
  const parsed = requestSchema.safeParse(payload);
  return parsed.success ? parsed.data : undefined;
}

/** The window of the selected model, or why there is none. Never a guess. */
export function contextWindowMessage(choice: ModelChoice): ContextMeterWindowMessage {
  const totalTokens = selectedModelCapacity(
    choice.routingMode,
    choice.selectedModel,
    choice.models,
  );
  if (totalTokens !== null) return { type: 'window', totalTokens, gap: null };
  const gap = isRouterSelectedMode(choice.routingMode) ? 'automatic' : 'unreported';
  return { type: 'window', totalTokens, gap };
}

/**
 * The meter for one measurement.
 *
 * The used total is the panel's own, the same one its token chip shows and the
 * compaction trigger receives, so the three cannot disagree. The window comes
 * from the catalogue the host owns and never from the panel.
 */
export function contextMeterReading(
  request: ContextMeterMeasureRequest,
  choice: ModelChoice,
): ContextMeterReadingMessage {
  const { totalTokens, gap } = contextWindowMessage(choice);
  return {
    ...contextMeter(request.usedTokens, totalTokens, contextBreakdown(request.usedTokens, request)),
    type: 'reading',
    threadId: request.threadId,
    gap,
    reservedTokens: contextBudget(totalTokens)?.reserved ?? null,
  };
}
