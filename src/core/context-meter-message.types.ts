import type { ContextMeterResult } from './context-meter.types';

/** Why there is no total: the router has not picked a model, or the model reports no window. */
export type ContextWindowGap = 'automatic' | 'unreported';

/** Panel to host: the total its token chip shows now, and the size of the text behind it. */
export interface ContextMeterMeasureRequest {
  readonly type: 'measure';
  /** Null before the first message of a new conversation is saved. */
  readonly threadId: string | null;
  readonly usedTokens: number;
  readonly messageBytes: number;
  readonly answerBytes: number;
}

/** Panel to host: the user pressed the summarize button under the meter. */
export interface ContextMeterCompactRequest {
  readonly type: 'compact';
  readonly threadId: string;
}

export type ContextMeterRequest = ContextMeterMeasureRequest | ContextMeterCompactRequest;

/** Host to panel: the window the next request will use; pushed on every state change. */
export interface ContextMeterWindowMessage {
  readonly type: 'window';
  readonly totalTokens: number | null;
  readonly gap: ContextWindowGap | null;
}

/** Host to panel: the meter for one measurement, which it names so a late answer can be dropped. */
export interface ContextMeterReadingMessage extends ContextMeterResult {
  readonly type: 'reading';
  readonly threadId: string | null;
  readonly gap: ContextWindowGap | null;
  /** Kept free for the answer; null when the window is unknown. */
  readonly reservedTokens: number | null;
}

/** Host to panel: the summarize request ended, whatever its outcome. */
export interface ContextMeterCompactEndedMessage {
  readonly type: 'compactEnded';
}
