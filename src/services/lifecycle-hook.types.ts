import type { AnnouncedHookPayload, RunHookEvent } from '../core/lifecycle-hook-events.types';
import type { HookDecision, LifecycleHook } from '../core/lifecycle-hook.types';

/** What running one hook command reports back. */
export interface HookRunResult {
  exitCode: number | undefined;
  timedOut: boolean;
  /** Redacted output (both streams), when the runner kept it. */
  output?: string;
}

/** How a hook command is actually executed. */
export interface HookRunnerPort {
  run(
    spec: {
      command: string;
      arguments: readonly string[];
      timeoutMs: number;
      /** What the hook reads on its standard input: one line of redacted, bounded JSON. */
      input: string;
    },
    signal?: AbortSignal,
  ): Promise<HookRunResult>;
}

/** What the hook service needs to reach. */
export interface LifecycleHookDependencies {
  readonly runner: HookRunnerPort;
  /**
   * The configured hooks, read at call time so a settings edit takes effect.
   * May be async: plugin hooks are read from disk.
   */
  readonly hooks: () => Promise<readonly LifecycleHook[]> | readonly LifecycleHook[];
  /** Whether VS Code considers this workspace trusted. */
  readonly trusted: () => boolean;
  readonly log: (command: string, error: unknown) => void;
  /** How long one hook may run; defaults to `HOOK_TIMEOUT_MS`. */
  readonly timeoutMs?: number;
}

/** The dispatcher's view of hooks: run them, learn whether the call may proceed. */
export interface LifecycleHookPort {
  run(
    event: RunHookEvent,
    toolName?: string,
    signal?: AbortSignal,
  ): Promise<{ blocked: boolean; reason: string; detail?: string }>;
}

/** Tells the hooks about a run start or end, approval, interrupt, compaction, sub-agent or model switch. */
export interface LifecycleEventPort {
  emit(payload: AnnouncedHookPayload, signal?: AbortSignal): Promise<HookDecision>;
}
