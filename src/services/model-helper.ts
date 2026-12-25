import * as vscode from 'vscode';

import { agentOperationErrorMessage } from '../backend/backend-error-message';
import { refusalCodeOf } from '../core/limit-refusal';
import { resolveModelSelection } from '../core/model-catalog';
import { threadTitleFor } from '../core/zero-retention';
import { zeroRetentionPosture } from '../core/zero-retention-posture';

import { ChatService } from './chat-service';
import {
  MODEL_HELPER_AUTO_KEY,
  MODEL_HELPER_PROMPT_LIMIT,
  MODEL_HELPER_TIMEOUT_MS,
} from './model-helper.constants';

import type { BackendClient } from '../backend/backend-client';
import type { ExtensionState } from '../core/extension-state';
import type { ResolvedModelSelection } from '../core/model-catalog';
import type { ModelHelper, ModelHelperRequest } from './feature-host.types';
import type { OneAnswer } from './runtime-one-answer.types';

function selectionFor(state: ExtensionState, modelKey: string | undefined): ResolvedModelSelection {
  const { models, routingMode, selectedModel } = state.snapshot;
  if (modelKey === MODEL_HELPER_AUTO_KEY) return { routingMode: 'AUTO' };
  if (modelKey === undefined) {
    // A saved model that has left the catalogue falls back to AUTO, as every run does.
    const gone =
      routingMode === 'MANUAL_MODEL' && !models.some((model) => model.key === selectedModel);
    if (gone) return { routingMode: 'AUTO' };
    return resolveModelSelection(routingMode, selectedModel, models);
  }
  try {
    return resolveModelSelection('MANUAL_MODEL', modelKey, models);
  } catch (error: unknown) {
    // Refused rather than rerouted: a different model may cost more or keep data elsewhere.
    throw new Error(vscode.l10n.t('The model chosen for this question is not available.'), {
      cause: error,
    });
  }
}

function assertAskable(state: ExtensionState, prompt: string): void {
  if (!state.snapshot.connected) {
    throw new Error(vscode.l10n.t('Sign in to ClawAI before asking a model.'));
  }
  if (prompt.trim().length === 0) {
    throw new Error(vscode.l10n.t('The question for the model is empty.'));
  }
  if (prompt.length > MODEL_HELPER_PROMPT_LIMIT) {
    throw new Error(
      vscode.l10n.t(
        'The question for the model is too long: the limit is {0} characters.',
        String(MODEL_HELPER_PROMPT_LIMIT),
      ),
    );
  }
}

/** Archived before anything is asked, so it never shows in the history list. */
async function openHelperThread(
  client: BackendClient,
  title: string,
  selection: ResolvedModelSelection,
  signal: AbortSignal,
): Promise<string> {
  signal.throwIfAborted();
  const thread = await client.createThread({
    title: threadTitleFor(title, zeroRetentionPosture.current()),
    routingMode: selection.routingMode,
    ...(selection.provider === undefined ? {} : { preferredProvider: selection.provider }),
    ...(selection.model === undefined ? {} : { preferredModel: selection.model }),
  });
  await client.updateThread(thread.id, { isArchived: true });
  signal.throwIfAborted();
  return thread.id;
}

/** Closing the stream alone would leave the server generating, on the user's meter. */
async function stopGeneration(client: BackendClient, threadId: string): Promise<void> {
  try {
    await client.cancelStream(threadId);
  } catch {
    // The caller is already being told the question stopped; that is the useful error.
  }
}

async function askOnThread(
  client: BackendClient,
  threadId: string,
  prompt: string,
  selection: ResolvedModelSelection,
  signal: AbortSignal,
  onRuntime: OneAnswer | undefined,
): Promise<string> {
  const answered = await onRuntime?.({ threadId, content: prompt, ...selection }, signal);
  if (answered !== undefined) return answered;
  try {
    // The answer is read from the stream: the POST returns the stored question, not the reply.
    const result = await new ChatService(client).send(
      {
        threadId,
        content: prompt,
        context: [],
        ...selection,
        attribution: { kind: 'subagent', name: 'helper' },
      },
      () => undefined,
      signal,
    );
    if (result.content.trim().length === 0) {
      throw new Error(vscode.l10n.t('The model returned an empty answer.'));
    }
    return result.content;
  } catch (error: unknown) {
    if (signal.aborted) await stopGeneration(client, threadId);
    throw error;
  }
}

/** One bounded question per call, each in an archived thread of its own. */
export function createModelHelper(
  backend: () => BackendClient,
  state: ExtensionState,
  onRuntime?: OneAnswer,
): ModelHelper {
  return {
    ask: async (input: ModelHelperRequest, signal?: AbortSignal): Promise<string> => {
      signal?.throwIfAborted();
      assertAskable(state, input.prompt);
      const selection = selectionFor(state, input.modelKey);
      const timeout = AbortSignal.timeout(MODEL_HELPER_TIMEOUT_MS);
      const bounded = signal === undefined ? timeout : AbortSignal.any([signal, timeout]);
      // One client for the whole call: signing in elsewhere must not split it across accounts.
      const client = backend();
      try {
        const threadId = await openHelperThread(client, input.title, selection, bounded);
        return await askOnThread(client, threadId, input.prompt, selection, bounded, onRuntime);
      } catch (error: unknown) {
        // The caller's own stop stays an abort, so it is not shown as a failure.
        signal?.throwIfAborted();
        if (timeout.aborted) {
          throw new Error(vscode.l10n.t('The model took too long to answer.'), { cause: error });
        }
        // A plan or credit refusal keeps its code: the caller's notice offers the upgrade from it.
        if (refusalCodeOf(error) !== undefined) throw error;
        throw new Error(agentOperationErrorMessage(error), { cause: error });
      }
    },
  };
}
