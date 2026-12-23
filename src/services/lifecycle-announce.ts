import type { NewHookEventPayload } from '../core/lifecycle-hook-events.types';
import type { LifecycleEventPort } from './lifecycle-hook.types';

/**
 * Tells the hooks about something nobody can refuse any more, without waiting.
 *
 * A failing hook is already logged by the hook service, and no failure here may
 * reach the work that was being announced.
 */
export function announceLifecycleEvent(
  hooks: LifecycleEventPort,
  payload: NewHookEventPayload,
): void {
  void hooks.emit(payload).catch(() => undefined);
}
