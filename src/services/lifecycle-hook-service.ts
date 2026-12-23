import { HOOK_TIMEOUT_MS, hooksForEvent } from '../core/lifecycle-hook';
import { decideFromHook } from '../core/lifecycle-hook-block';
import { lifecycleHookInput } from '../core/lifecycle-hook-input';

import type {
  HookPayload,
  NewHookEventPayload,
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
  constructor(private readonly dependencies: LifecycleHookDependencies) {}

  run(event: RunHookEvent, toolName?: string, signal?: AbortSignal): Promise<HookDecision> {
    return this.runHooks(
      { event, ...(toolName === undefined ? {} : { toolName }) },
      toolName,
      signal,
    );
  }

  /** Runs the hooks of an event that carries its own details. */
  emit(payload: NewHookEventPayload, signal?: AbortSignal): Promise<HookDecision> {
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
      if (decision.reason !== 'passed') notable = decision;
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
        { command: hook.command, arguments: hook.arguments, timeoutMs: HOOK_TIMEOUT_MS, input },
        signal,
      );
      if (result.timedOut) this.dependencies.log(hook.command, new Error('The hook timed out.'));
      return decideFromHook(hook, result.exitCode, result.timedOut);
    } catch (error: unknown) {
      this.dependencies.log(hook.command, error);
      return decideFromHook(hook, undefined, false);
    }
  }
}
