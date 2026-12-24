import { z } from 'zod';

import { totalAttachmentBytes } from '../core/chat-attachment';
import { EMPTY_CONTEXT } from '../core/empty-context';
import { runtimeChatFallback, runtimePromptFallback } from '../core/runtime/runtime-chat-route';

import { userSetting } from './feature-settings';
import { runtimeConcurrencyKey } from './generation-scheduler';
import { runStudioRequest } from './studio-request';

import type { ExtensionState } from '../core/extension-state';
import type {
  RuntimeChatCandidate,
  RuntimeChatHost,
  RuntimeChatPort,
  RuntimeChatTurn,
} from './runtime-chat.types';

/** Off unless the user turned it on in their own settings; a repository cannot. */
export function runtimeChatEnabled(): boolean {
  return userSetting('chat.useRuntimeV2', z.boolean(), false);
}

export function runtimeChatPort(
  logger: RuntimeChatPort['logger'],
  studio: RuntimeChatPort['studio'],
): RuntimeChatPort {
  return { enabled: runtimeChatEnabled, logger, studio };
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
  });
  if (blocked !== undefined) {
    logOlderPath(blocked);
    return undefined;
  }
  const prompt = await candidate.prompt();
  // Measured with the plan-mode and style text, which the run start adds itself.
  const oversized =
    prompt.trim().length === 0
      ? runtimePromptFallback(prompt)
      : runtimePromptFallback(candidate.session.preparePrompt(prompt));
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

/**
 * Queues one chat turn as a read-only Runtime V2 run.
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
    'chat',
    turn.content,
    async (signal) => {
      host.assertAdmission(turn.admission);
      signal.throwIfAborted();
      host.state.update({ contextReceipt: EMPTY_CONTEXT.receipt });
      await runStudioRequest(
        {
          view: () => host.view(),
          logger: runtime.logger,
          studio: runtime.studio,
          acquireAttachments: (attachments, requestSignal, id) =>
            host.attachments.acquire(attachments, requestSignal, id),
          thread: () => chatThread(host, turn),
        },
        {
          prompt: turn.prompt,
          attachments: turn.attachments,
          selection: turn.selection,
          requestId: turn.requestId,
          signal,
          readOnly: true,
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
