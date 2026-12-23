import type { ExtensionSnapshot } from './extension-state';
import type { ModelSwitchHookPayload } from './lifecycle-hook-events.types';
import type { ModelChoice } from './model-switch.types';

/** The signed-in user's model choice, or none while there is no connected account to own one. */
export function modelChoiceOf(
  snapshot: Pick<ExtensionSnapshot, 'connected' | 'routingMode' | 'selectedModel' | 'user'>,
): ModelChoice | undefined {
  if (!snapshot.connected) return undefined;
  return {
    accountId: snapshot.user?.id,
    label: snapshot.routingMode === 'MANUAL_MODEL' ? snapshot.selectedModel : snapshot.routingMode,
  };
}

/**
 * The switch between two observed choices, if there was one.
 *
 * Connecting, signing out and changing account all move the model setting
 * without anybody switching model, so only two choices of one account count.
 */
export function modelSwitchBetween(
  previous: ModelChoice | undefined,
  current: ModelChoice | undefined,
): ModelSwitchHookPayload | undefined {
  if (previous === undefined || current === undefined) return undefined;
  if (previous.accountId !== current.accountId || previous.label === current.label) {
    return undefined;
  }
  return { event: 'model-switch', from: previous.label, to: current.label, reason: 'user' };
}
