import { isRouterSelectedMode } from '../configuration';
import { resolveSmartContext } from '../context-mode';

import {
  RUNTIME_START_LONG_PROMPT_CHARACTERS,
  RUNTIME_START_PROMPT_BYTES,
  RUNTIME_START_PROMPT_RESERVE_BYTES,
} from './runtime-chat-route.constants';
import { READ_ONLY_RUN_TOOLS } from './runtime-read-only.constants';

import type { RuntimeChatFallbackReason, RuntimeChatRouteInput } from './runtime-chat-route.types';
import type { RuntimeStartFieldSupport } from './runtime-negotiation';

function carriesContext(input: RuntimeChatRouteInput): boolean {
  if (input.contextMode !== 'smart') return input.contextMode !== 'none';
  return input.readiness === undefined || resolveSmartContext(input.readiness) !== 'none';
}

export function wantsResearch(mode: RuntimeChatRouteInput['researchMode']): boolean {
  return mode !== undefined && mode !== 'NONE';
}

/**
 * Releases 1.332.9 to 1.334 name `research` but only store the mode and search
 * nothing. The release that searches is the one that also takes a run with no
 * tools, so that flag is asked for too. It searches for a read-only run only.
 */
export function runsResearch(fields: RuntimeStartFieldSupport | undefined): boolean {
  return (
    fields?.research === true && fields.readOnly === true && fields.emptyReadOnlyCatalog === true
  );
}

/** A router mode the `AUTO` provider and model cannot express on their own. */
export function namesRouterMode(mode: RuntimeChatRouteInput['routingMode']): boolean {
  return isRouterSelectedMode(mode) && mode !== 'AUTO';
}

export function offersReadTools(manifest: RuntimeChatRouteInput['manifest']): boolean {
  return (
    manifest?.targets.some((target) =>
      target.capabilities.some((capability) => READ_ONLY_RUN_TOOLS.has(capability)),
    ) ?? false
  );
}

/**
 * Whether this turn can run with no tool at all: where the workspace offers no
 * read tool (an untrusted one), a turn that writes nothing still gets an answer
 * on a server that takes an empty read-only catalog.
 */
function runsWithoutTools(
  input: RuntimeChatRouteInput,
  fields: RuntimeStartFieldSupport | undefined,
): boolean {
  return (
    input.manifest !== undefined &&
    input.writes !== true &&
    fields?.readOnly === true &&
    fields.emptyReadOnlyCatalog === true
  );
}

/** What stops a run for want of tools: none to read with, or no way to give a question what chat gives. */
function toolsFallback(
  input: RuntimeChatRouteInput,
  fields: RuntimeStartFieldSupport | undefined,
): RuntimeChatFallbackReason | undefined {
  // A start with no tools is taken only from a read-only run on a server that says so.
  if (!offersReadTools(input.manifest) && !runsWithoutTools(input, fields)) return 'no-read-tools';
  // A question may ask for a file, a picture or a connected app, which only a marked run is given: never text instead.
  return input.writes !== true && fields?.chatTurn !== true ? 'chat-features' : undefined;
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
  const { startFields } = input.protocol.descriptor;
  // AUTO is no request for the web, so a server that cannot search still answers here.
  if (
    wantsResearch(input.researchMode) &&
    input.researchMode !== 'AUTO' &&
    !runsResearch(startFields)
  ) {
    return 'research-mode';
  }
  if (startFields?.workspaceContext !== true && carriesContext(input)) return 'context-mode';
  // The start names a provider and a model, or AUTO: another router mode needs its own field.
  if (startFields?.routingMode !== true && namesRouterMode(input.routingMode)) return 'router-mode';
  return toolsFallback(input, startFields);
}

/** Whether the composed request fits the run start's `prompt` field. */
export function runtimePromptFallback(
  prompt: string,
  fields?: RuntimeStartFieldSupport,
): RuntimeChatFallbackReason | undefined {
  if (prompt.trim().length === 0) return 'prompt-empty';
  if (fields?.longPrompt === true) {
    return prompt.length > RUNTIME_START_LONG_PROMPT_CHARACTERS ? 'prompt-too-long' : undefined;
  }
  const bytes = new TextEncoder().encode(prompt).byteLength;
  return bytes > RUNTIME_START_PROMPT_BYTES - RUNTIME_START_PROMPT_RESERVE_BYTES
    ? 'prompt-too-long'
    : undefined;
}
