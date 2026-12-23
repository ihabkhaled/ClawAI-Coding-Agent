import { isRouterSelectedMode } from '../configuration';
import { resolveSmartContext } from '../context-mode';

import {
  RUNTIME_START_PROMPT_BYTES,
  RUNTIME_START_PROMPT_RESERVE_BYTES,
} from './runtime-chat-route.constants';
import { READ_ONLY_RUN_TOOLS } from './runtime-read-only.constants';

import type { RuntimeChatFallbackReason, RuntimeChatRouteInput } from './runtime-chat-route.types';

function carriesContext(input: RuntimeChatRouteInput): boolean {
  if (input.contextMode !== 'smart') return input.contextMode !== 'none';
  return input.readiness === undefined || resolveSmartContext(input.readiness) !== 'none';
}

function offersReadTools(manifest: RuntimeChatRouteInput['manifest']): boolean {
  return (
    manifest?.targets.some((target) =>
      target.capabilities.some((capability) => READ_ONLY_RUN_TOOLS.has(capability)),
    ) ?? false
  );
}

/**
 * What a V2 run start cannot carry for this turn, or undefined when it carries
 * everything. Anything listed here would otherwise be dropped in silence, so
 * the turn keeps the older path instead.
 */
export function runtimeChatFallback(
  input: RuntimeChatRouteInput,
): RuntimeChatFallbackReason | undefined {
  if (input.protocol.mode !== 'runtime-v2') return 'old-server';
  if (input.researchMode !== undefined && input.researchMode !== 'NONE') return 'research-mode';
  if (carriesContext(input)) return 'context-mode';
  // The start names a provider and a model, or AUTO: the other router modes have no field.
  if (isRouterSelectedMode(input.routingMode) && input.routingMode !== 'AUTO') return 'router-mode';
  // The start needs at least one tool, and an untrusted workspace offers none.
  if (!offersReadTools(input.manifest)) return 'no-read-tools';
  return undefined;
}

/** Whether the composed request fits the run start's `prompt` field. */
export function runtimePromptFallback(prompt: string): RuntimeChatFallbackReason | undefined {
  if (prompt.trim().length === 0) return 'prompt-empty';
  const bytes = new TextEncoder().encode(prompt).byteLength;
  return bytes > RUNTIME_START_PROMPT_BYTES - RUNTIME_START_PROMPT_RESERVE_BYTES
    ? 'prompt-too-long'
    : undefined;
}
