import type { VisionAskInput } from './vision-tool.types';

/** The signed-in HTTP call the vision port already makes. */
export type VisionCall = (
  path: string,
  options?: {
    readonly method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
    readonly body?: unknown;
    readonly signal?: AbortSignal | undefined;
  },
) => Promise<Record<string, unknown>>;

export interface VisionRunParts {
  readonly baseUrl: string;
  readonly token: () => string | undefined;
  readonly fetcher: typeof fetch;
  readonly call: VisionCall;
  readonly answerTimeoutMs: number;
  readonly signal: AbortSignal | undefined;
}

export interface VisionRunQuestion {
  readonly threadId: string;
  readonly fileId: string;
  readonly input: VisionAskInput;
}
