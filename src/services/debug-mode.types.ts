import type { DebugReproduction, ProbeLine } from '../core/debug-probes.types';
import type { GoalConversation, GoalTurnOutcome } from './goal-mode-runner.types';

/** What survives a reload: enough to find every temporary line again. */
export interface DebugRecord {
  readonly tag: string;
  readonly startedAt: number;
}

export interface ProbeFile {
  readonly uri: string;
  /** The path as the user reads it. */
  readonly label: string;
  readonly lines: readonly ProbeLine[];
  /** The editor's copy is clean, but the file on disk is not until it is saved. */
  readonly unsaved?: true;
}

export interface ProbeScan {
  readonly files: readonly ProbeFile[];
  /** False when a file that may hold a temporary line could not be read. */
  readonly complete: boolean;
}

export type DebugPhase = 'cleaning' | 'leftovers' | 'running' | 'waiting';

export interface DebugModeView {
  readonly phase: DebugPhase;
  readonly tag: string;
  readonly files: readonly ProbeFile[];
  readonly lineCount: number;
  readonly removableCount: number;
  /** False after a reload: the conversation the lines belong to is no longer held. */
  readonly canContinue: boolean;
}

export type DebugModeNotice =
  | { readonly kind: 'waiting'; readonly view: DebugModeView }
  | { readonly kind: 'leftovers'; readonly view: DebugModeView }
  /** Nothing was found, but not every file could be read. */
  | { readonly kind: 'unchecked'; readonly view: DebugModeView }
  | { readonly kind: 'clean'; readonly early: boolean };

export interface DebugStartRequest {
  readonly description: string;
  readonly reproduction: DebugReproduction;
  readonly record: DebugRecord;
}

/** What the user can do with an open session. */
export type DebugAction = 'keep' | 'recheck' | 'remove' | 'reproduced' | 'show' | 'stop';

export interface DebugInput {
  readonly description: string;
  readonly reproduction: DebugReproduction;
}

/** Everything a debug session needs from the editor. */
export interface DebugModePorts {
  openConversation(description: string): Promise<GoalConversation>;
  /** Must cancel its run when the signal aborts, and settle only once the run is over. */
  runTurn(
    prompt: string,
    conversation: GoalConversation,
    signal: AbortSignal,
  ): Promise<GoalTurnOutcome>;
  scan(record: DebugRecord): Promise<ProbeScan>;
  /** Deletes the removable lines through the reviewed edit path. */
  remove(record: DebugRecord, files: readonly ProbeFile[]): Promise<void>;
  save(record: DebugRecord | undefined): Promise<void>;
  changed(view: DebugModeView | undefined): void;
  notify(notice: DebugModeNotice): void;
  failed(error: unknown): void;
}
