import { z } from 'zod';

import { totalAttachmentBytes } from '../core/chat-attachment';
import { contextualPrompt } from '../core/context-prompt';
import { outsideReadingField } from '../core/outside-reading';
import {
  namesRouterMode,
  offersReadTools,
  runtimeChatFallback,
  runtimePromptFallback,
  wantsResearch,
} from '../core/runtime/runtime-chat-route';
import {
  RUNTIME_ENGINE_ON_BY_DEFAULT,
  RUNTIME_START_CLIENT_INTENT_CHARACTERS,
} from '../core/runtime/runtime-chat-route.constants';

import { userSetting } from './feature-settings';
import { runtimeConcurrencyKey } from './generation-scheduler';
import { runStudioRequest } from './studio-request';

import type { CollectedContext } from '../core/context-collector';
import type { ExtensionState } from '../core/extension-state';
import type {
  RuntimeProtocolSelection,
  RuntimeStartFieldSupport,
} from '../core/runtime/runtime-negotiation';
import type { RuntimeStartCarriers } from '../core/runtime-start-carriers.types';
import type {
  RuntimeChatCandidate,
  RuntimeChatHost,
  RuntimeChatPort,
  RuntimeChatTurn,
} from './runtime-chat.types';

/** The user's own setting, else the release's default; a repository cannot change it. */
export function runtimeChatEnabled(): boolean {
  return userSetting('chat.useRuntimeV2', z.boolean(), RUNTIME_ENGINE_ON_BY_DEFAULT);
}

export function runtimeChatPort(
  logger: RuntimeChatPort['logger'],
  studio: RuntimeChatPort['studio'],
  onOldServer: () => void = () => undefined,
): RuntimeChatPort {
  let told = false;
  return {
    enabled: runtimeChatEnabled,
    logger,
    studio,
    // Once per window: every turn on such a server takes the same path.
    oldServer: () => {
      if (told) return;
      told = true;
      onOldServer();
    },
  };
}

/** Fallback reasons that mean the server, not this turn, is behind. */
const SERVER_LACKS: ReadonlySet<string> = new Set([
  'chat-features',
  'context-mode',
  'research-mode',
  'router-mode',
]);

/** What this server says a run start may carry. */
function startFieldsOf(protocol: RuntimeProtocolSelection): RuntimeStartFieldSupport | undefined {
  return protocol.mode === 'runtime-v2' ? protocol.descriptor.startFields : undefined;
}

/**
 * The prompt to send through Runtime V2, or undefined to keep the older path.
 * Every fallback is logged with its reason: a user who turned the setting on
 * and sees no difference needs to know why.
 */
export async function planRuntimeChat(
  runtime: RuntimeChatPort | undefined,
  state: ExtensionState,
  candidate: RuntimeChatCandidate,
): Promise<string | undefined> {
  if (!runtime?.enabled()) return undefined;
  const { protocolSelection, capabilityManifest } = state.snapshot.runtime;
  const logOlderPath = (reason: string): void => {
    runtime.logger.info('Chat kept on the older engine', {
      requestId: candidate.requestId,
      reason,
      ...(protocolSelection.mode === 'legacy-v1' ? { protocol: protocolSelection.reason } : {}),
    });
  };
  const blocked = runtimeChatFallback({
    protocol: protocolSelection,
    manifest: capabilityManifest,
    contextMode: candidate.contextMode,
    readiness: state.snapshot.workspaceReadiness,
    researchMode: candidate.researchMode,
    routingMode: candidate.selection.routingMode,
    writes: candidate.writes,
  });
  if (blocked !== undefined) {
    logOlderPath(blocked);
    // A server with no V2 at all is already told about when it is negotiated.
    if (protocolSelection.mode === 'runtime-v2' && SERVER_LACKS.has(blocked)) {
      runtime.oldServer?.();
    }
    return undefined;
  }
  const fields = startFieldsOf(protocolSelection);
  const prompt = await candidate.prompt();
  // Measured with the plan-mode and style text, which the run start adds itself.
  const oversized =
    prompt.trim().length === 0
      ? runtimePromptFallback(prompt, fields)
      : runtimePromptFallback(candidate.session.preparePrompt(prompt), fields);
  if (oversized === undefined) return prompt;
  logOlderPath(oversized);
  return undefined;
}

async function chatThread(host: RuntimeChatHost, turn: RuntimeChatTurn): Promise<string> {
  const existing = await host.conversations.threadForRequest(turn.requestId);
  if (existing !== undefined) return existing;
  const threadId = await host.chat.createThread({ content: turn.content, ...turn.selection });
  host.conversations.recordThread(turn.requestId, threadId);
  return threadId;
}

/** The collected files as the block the older path puts inside the message; empty when there are none. */
function contextBlock(collected: CollectedContext): string {
  if (collected.files.length === 0) return '';
  return contextualPrompt('', collected.files, collected.receipt).content.trim();
}

/**
 * The fields beside the prompt, each only when this server named it. The route
 * already kept a turn that needs a field the server lacks on the older path.
 */
export function chatCarriers(
  state: ExtensionState,
  turn: Pick<RuntimeChatTurn, 'content' | 'researchMode' | 'selection' | 'writes'> & {
    readonly attachments?: RuntimeChatTurn['attachments'];
    /** The answer is shown where a permission card can be pressed: the chat panel. */
    readonly cards?: true;
  },
  collected: CollectedContext,
): RuntimeStartCarriers {
  const { protocolSelection } = state.snapshot.runtime;
  if (protocolSelection.mode !== 'runtime-v2') return {};
  const supported: RuntimeStartFieldSupport = protocolSelection.descriptor.startFields ?? {};
  const { routingMode } = turn.selection;
  const context = contextBlock(collected);
  const { researchMode } = turn;
  const wanted: RuntimeStartCarriers = {
    // Read-only runs only: web text must never reach a run that may write.
    ...(turn.writes !== true && researchMode !== undefined && wantsResearch(researchMode)
      ? { researchMode }
      : {}),
    ...(context.length > 0 ? { workspaceContext: context } : {}),
    ...(namesRouterMode(routingMode) ? { routingMode } : {}),
    clientIntent: turn.content.slice(0, RUNTIME_START_CLIENT_INTENT_CHARACTERS),
    ...(turn.writes === true ? {} : { readOnly: true, chatTurn: true }),
    ...(turn.writes !== true && turn.cards === true ? { approvalCards: true } : {}),
    ...outsideReadingField({
      typed: turn.content,
      attachments: turn.attachments,
      writes: turn.writes === true,
      permissionMode: state.snapshot.permissionMode,
    }),
  };
  return Object.fromEntries(
    Object.entries(wanted).filter(
      ([field]) =>
        supported[field === 'researchMode' ? 'research' : (field as keyof typeof supported)] ===
        true,
    ),
  );
}

/** True when the workspace offers no read tool, so the run is started with none. */
export function runsWithNoTools(state: ExtensionState): true | undefined {
  return offersReadTools(state.snapshot.runtime.capabilityManifest) ? undefined : true;
}

/**
 * Queues one turn as a Runtime V2 run, read-only unless the turn says it writes.
 *
 * It shares the key of every other V2 run, because one extension host drives
 * one at a time. A run that was started never falls back afterwards: the
 * server may already have billed it, and a second send would bill it twice.
 */
export function enqueueRuntimeChat(
  host: RuntimeChatHost,
  runtime: RuntimeChatPort,
  turn: RuntimeChatTurn,
): Promise<void> {
  return host.generations.enqueue(
    turn.requestId,
    turn.writes === true ? 'agent' : 'chat',
    turn.content,
    async (signal) => {
      host.assertAdmission(turn.admission);
      signal.throwIfAborted();
      const collected = await turn.collect(signal);
      signal.throwIfAborted();
      host.state.update({ contextReceipt: collected.receipt });
      const carriers = chatCarriers(host.state, { ...turn, cards: true }, collected);
      await runStudioRequest(
        {
          view: () => host.view(),
          logger: runtime.logger,
          studio: runtime.studio,
          acquireAttachments: (attachments, requestSignal, id) =>
            host.attachments.acquire(attachments, requestSignal, id),
          thread: () => chatThread(host, turn),
          answered: (threadId) => {
            if (turn.writes !== true) host.offerFile?.(threadId);
          },
        },
        {
          prompt: turn.prompt,
          request: turn.content,
          attachments: turn.attachments,
          selection: turn.selection,
          requestId: turn.requestId,
          signal,
          ...(turn.writes === true ? {} : { readOnly: true }),
          ...(turn.writes === true && turn.researchMode !== undefined
            ? { webMode: turn.researchMode }
            : {}),
          ...(runsWithNoTools(host.state) === undefined ? {} : { noTools: true }),
          ...(Object.keys(carriers).length === 0 ? {} : { carriers }),
        },
      );
    },
    {
      concurrencyKey: runtimeConcurrencyKey(turn.admission.threadId ?? turn.requestId),
      modelLabel: turn.modelLabel,
      retainedBytes: totalAttachmentBytes(turn.attachments),
    },
  );
}
