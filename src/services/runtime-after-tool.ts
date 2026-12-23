import type { LifecycleHookPort } from './lifecycle-hook.types';

/**
 * Runs the command a person set to run after a tool call, once the call worked,
 * and puts a failure in the result the agent is about to read so it can repair
 * what it broke. A failed call left nothing to check, so it runs nothing.
 *
 * `signal` is the run's own, so Stop ends the command at once.
 */
export async function withAfterToolReport<
  T extends { readonly status: string; readonly modelText?: string },
>(
  hooks: LifecycleHookPort | undefined,
  invocation: { readonly toolName: string },
  outcome: T,
  signal: AbortSignal,
): Promise<T> {
  if (outcome.status !== 'succeeded') return outcome;
  const after = await hooks?.run('after-tool', invocation.toolName, signal);
  signal.throwIfAborted();
  if (after?.detail === undefined) return outcome;
  const modelText = [outcome.modelText, after.detail].filter((text) => text !== undefined);
  return { ...outcome, modelText: modelText.join('\n\n') };
}
