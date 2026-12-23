/** The only Debug Adapter Protocol requests ClawAI sends. None runs code or moves the program. */
export type DebugReadRequest = 'scopes' | 'stackTrace' | 'threads' | 'variables';

/** Where a stack frame's source is, as far as ClawAI may say. */
export type DebugSourcePlace =
  | { readonly kind: 'workspace'; readonly path: string }
  | { readonly kind: 'excluded' }
  | { readonly kind: 'outside' };

export interface PausedDebugTarget {
  readonly sessionName: string;
  readonly sessionType: string;
  readonly threadId: number;
  readonly frameId: number;
  readonly request: (command: DebugReadRequest, args: object) => PromiseLike<unknown>;
  readonly place: (sourcePath: string | undefined) => DebugSourcePlace;
  /** False once the program was continued or another frame was picked. */
  readonly stillPaused: () => boolean;
}

export interface DebugReadLimits {
  readonly depth: number;
  readonly timeoutMs: number;
}

export interface DebugThreadView {
  readonly name: string;
  readonly selected: boolean;
}

export interface DebugFrameView {
  readonly name: string;
  /** A workspace path, or why there is none. */
  readonly source: string;
  readonly line?: number;
  /** The frame whose variables follow. */
  readonly inspected: boolean;
}

export interface DebugVariableView {
  readonly name: string;
  readonly value: string;
  readonly type?: string;
  readonly children?: readonly DebugVariableView[];
}

export interface DebugScopeView {
  readonly name: string;
  readonly variables: readonly DebugVariableView[];
}

export interface DebugState {
  readonly session: string;
  readonly type: string;
  readonly threads: readonly DebugThreadView[];
  readonly stack: readonly DebugFrameView[];
  readonly scopes: readonly DebugScopeView[];
  /** True when a limit left something out or the debugger did not answer for a part. */
  readonly incomplete: boolean;
}
