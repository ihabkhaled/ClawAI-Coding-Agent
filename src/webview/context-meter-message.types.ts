import type { ContextMeterCategory, ContextMeterState } from '../core/context-meter.types';

/** One category's share of the tokens already spent, as sent to the panel. */
export interface ContextMeterBreakdownEntry {
  readonly category: ContextMeterCategory;
  readonly tokens: number;
}

/** Host to panel: the context meter for one conversation, recomputed after each turn. */
export interface ContextMeterMessage {
  readonly type: 'contextMeter';
  readonly threadId: string;
  readonly state: ContextMeterState;
  readonly usedTokens: number;
  readonly totalTokens: number | null;
  readonly percent: number | null;
  readonly offerCompaction: boolean;
  readonly breakdown: readonly ContextMeterBreakdownEntry[];
}

/** The part of an open conversation panel a context meter update needs. */
export interface ContextMeterPanel {
  readonly descriptor: { readonly threadId?: string | undefined };
  readonly target: {
    readonly webview: { postMessage(message: unknown): PromiseLike<boolean> };
  };
}
