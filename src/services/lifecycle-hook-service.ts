import { HOOK_TIMEOUT_MS, hooksForEvent } from '../core/lifecycle-hook';
import { decideFromHook } from '../core/lifecycle-hook-block';
import { lifecycleHookInput } from '../core/lifecycle-hook-input';
import { afterToolReport } from '../core/lifecycle-hook-report';

import type {
  AnnouncedHookPayload,
  HookPayload,
  RunHookEvent,
} from '../core/lifecycle-hook-events.types';
import type { HookDecision, LifecycleHook } from '../core/lifecycle-hook.types';
import type {
  LifecycleEventPort,
  LifecycleHookDependencies,
  LifecycleHookPort,
} from './lifecycle-hook.types';

/** Nothing ran, so nothing was refused. */
const ALLOWED: HookDecision = { blocked: false, reason: 'passed' };

/**
 * Runs the commands a user attached to moments in a run.
 *
 * Hooks come from the user's own VS Code settings or a plugin whose hooks they
 * approved, never from the repository. That is the whole security design and it
 * is worth stating plainly: a hook runs a command, and a hook read from
 * workspace content would mean cloning a repository is enough to execute code.
 * Project configuration in this extension may only ever tighten what is allowed
 * — `.clawai/policies/policy.json` has no `allow` outcome for exactly this
 * reason — and a hook is the opposite of a tightening.
 *
 * Only a hook that asked to be blocking, on an event that has not happened yet,
 * can stop anything, and it does so when it fails, hangs or cannot start. Every
 * other hook is advisory, so a broken one slows a run rather than halting it.
 */
export class LifecycleHookService implements LifecycleHookPort, LifecycleEventPort {
  /** After-tool runs in progress, by tool name; see `runAfterTool`. */
  private readonly afterTool = new Map<string, { again: boolean; finished: Promise<void> }>();

  constructor(private readonly dependencies: LifecycleHookDependencies) {}

  run(event: RunHookEvent, toolName?: string, signal?: AbortSignal): Promise<HookDecision> {
    if (event === 'after-tool') return this.runAfterTool(toolName ?? '', signal);
    return this.runHooks(
      { event, ...(toolName === undefined ? {} : { toolName }) },
      toolName,
      signal,
    );
  }

  /**
   * One run for a batch of edits. Several tool calls of the same tool often end
   * together; the command that checks the project should not start once per call.
   * A call that arrives while the command is running asks for one more run after
   * it, so the last edit is always checked, and waits for it. Only the call that
   * started the work is given the report, so the agent hears about a failure once.
   */
  private async runAfterTool(toolName: string, signal?: AbortSignal): Promise<HookDecision> {
    const running = this.afterTool.get(toolName);
    if (running !== undefined) {
      running.again = true;
      await running.finished;
      return ALLOWED;
    }
    const state = { again: false, finished: Promise.resolve() };
    let release: () => void = () => undefined;
    state.finished = new Promise<void>((resolve) => {
      release = resolve;
    });
    this.afterTool.set(toolName, state);
    try {
      let decision = await this.runHooks({ event: 'after-tool', toolName }, toolName, signal);
      while (state.again && signal?.aborted !== true) {
        state.again = false;
        decision = await this.runHooks({ event: 'after-tool', toolName }, toolName, signal);
      }
      return decision;
    } finally {
      this.afterTool.delete(toolName);
      release();
    }
  }

  /** Runs the hooks of an event that carries its own details. */
  emit(payload: AnnouncedHookPayload, signal?: AbortSignal): Promise<HookDecision> {
    const toolName = payload.event === 'approval-requested' ? payload.toolName : undefined;
    return this.runHooks(payload, toolName, signal);
  }

  private async runHooks(
    payload: HookPayload,
    toolName: string | undefined,
    signal: AbortSignal | undefined,
  ): Promise<HookDecision> {
    if (!this.dependencies.trusted()) return ALLOWED;
    const hooks = hooksForEvent(await this.dependencies.hooks(), payload.event, toolName);
    if (hooks.length === 0) return ALLOWED;
    const input = lifecycleHookInput(payload);
    // The last thing worth reporting, not merely whether anything blocked. A
    // caller that only learned "allowed" could never tell the user their hook
    // failed or hung, which is the case they most need to hear about.
    let notable = ALLOWED;
    for (const hook of hooks) {
      const decision = await this.runOne(hook, input, signal);
      // The first refusal ends it: later hooks cannot un-refuse, and running
      // them would be doing work on behalf of a call that is not happening.
      if (decision.blocked) return decision;
      if (decision.reason !== 'passed') {
        const detail = [notable.detail, decision.detail].filter((text) => text !== undefined);
        notable = { ...decision, ...(detail.length === 0 ? {} : { detail: detail.join('\n\n') }) };
      }
    }
    return notable;
  }

  private async runOne(
    hook: LifecycleHook,
    input: string,
    signal: AbortSignal | undefined,
  ): Promise<HookDecision> {
    try {
      const result = await this.dependencies.runner.run(
        {
          command: hook.command,
          arguments: hook.arguments,
          timeoutMs: this.dependencies.timeoutMs ?? HOOK_TIMEOUT_MS,
          input,
        },
        signal,
      );
      if (result.timedOut) this.dependencies.log(hook.command, new Error('The hook timed out.'));
      return this.withReport(hook, decideFromHook(hook, result.exitCode, result.timedOut), result);
    } catch (error: unknown) {
      this.dependencies.log(hook.command, error);
      return this.withReport(hook, decideFromHook(hook, undefined, false), {
        exitCode: undefined,
        timedOut: false,
      });
    }
  }

  /** An after-tool command that did not pass is reported to the agent, which can fix what it broke. */
  private withReport(
    hook: LifecycleHook,
    decision: HookDecision,
    result: { exitCode: number | undefined; timedOut: boolean; output?: string },
  ): HookDecision {
    if (hook.event !== 'after-tool' || decision.reason === 'passed') return decision;
    return { ...decision, detail: afterToolReport(hook, result) };
  }
}
