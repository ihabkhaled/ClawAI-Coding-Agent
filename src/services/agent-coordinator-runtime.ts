import * as vscode from 'vscode';
import { z } from 'zod';

import { BackendClient } from '../backend/backend-client';
import { isRoutingModeName } from '../core/configuration';
import { effortFetch } from '../core/effort-header';
import { MAX_ACTIVE_GENERATIONS } from '../core/generation-queue';
import { DEFAULT_CONCURRENT_RUNS, effectiveRunLimit } from '../core/runtime/run-limit';

import { pickedModelEffort } from './configuration-service';
import { userSetting } from './feature-settings';
import { generationConcurrencyKey, runtimeConcurrencyKey } from './generation-scheduler';

import type { ExtensionState } from '../core/extension-state';
import type { SessionVault } from '../core/session-vault';
import type { OutputLogger } from '../infrastructure/output-logger';
import type { ConfigurationService } from './configuration-service';
import type { RuntimeConfiguration } from './configuration-service';

export function createBackendClient(
  configuration: RuntimeConfiguration,
  sessionVault: SessionVault,
): BackendClient {
  return new BackendClient({
    backendUrl: configuration.backendUrl,
    timeoutMs: configuration.requestTimeoutMs,
    sessionVault,
    fetcher: effortFetch(() => pickedModelEffort(vscode.workspace.getConfiguration('clawAI'))),
  });
}

export function prepareGeneration(state: ExtensionState): Promise<void> {
  state.update({
    backendStatus: state.snapshot.connected ? 'connected' : 'loading',
    lastError: undefined,
  });
  if (!state.snapshot.connected) {
    return Promise.reject(new Error(vscode.l10n.t('Connect to ClawAI before sending a request.')));
  }
  return Promise.resolve();
}

export function resetAccountScopedState(state: ExtensionState): void {
  state.resetRuntime();
  state.update({
    agentRun: undefined,
    agentRuns: {},
    approvalRequest: undefined,
    questionRequest: undefined,
    findings: [],
    tasks: [],
    artifacts: [],
    organizationPolicy: undefined,
    backendStatus: 'disconnected',
    busy: false,
    connected: false,
    contextReceipt: undefined,
    entitlements: undefined,
    generationQueue: {
      active: [],
      capacity: 2,
      pending: [],
    },
    history: [],
    lastError: undefined,
    modelWarnings: [],
    models: [],
    routingMode: 'AUTO',
    selectedModel: '',
    usage: undefined,
    wallet: undefined,
    user: undefined,
  });
}

export function removeSettledAgentRun(state: ExtensionState, requestId: string): void {
  const agentRuns = Object.fromEntries(
    Object.entries(state.snapshot.agentRuns).filter(([id]) => id !== requestId),
  );
  state.update({
    agentRun: Object.values(agentRuns).at(-1),
    agentRuns,
  });
}

export async function applyModelSelection(
  modelKey: string | undefined,
  state: ExtensionState,
  configuration: ConfigurationService,
  pickModel: () => Promise<string | null>,
): Promise<void> {
  const selection = modelKey ?? (await pickModel());
  if (selection === null) {
    return;
  }
  // A router mode arrives here in the same field a model key does, because the
  // panel offers them in one list: the user is choosing how the next request is
  // routed, and "pick this model" is one of the answers.
  if (isRoutingModeName(selection)) {
    await configuration.selectRoutingMode(selection);
  } else {
    if (!state.snapshot.models.some((model) => model.key === selection)) {
      throw new Error(vscode.l10n.t('The selected model is not available.'));
    }
    await configuration.selectManual(selection);
  }
  const updated = configuration.read();
  state.update({
    routingMode: updated.routingMode,
    selectedModel: updated.selectedModel,
  });
}

export async function cancelRemoteGeneration(
  backend: BackendClient,
  logger: OutputLogger,
  threadId: string | null,
): Promise<void> {
  if (threadId === null) {
    return;
  }
  try {
    await backend.cancelStream(threadId);
  } catch (error: unknown) {
    logger.warn('ClawAI remote generation cancellation failed.', error);
  }
}

export async function cancelRemoteGenerations(
  backend: BackendClient,
  logger: OutputLogger,
  threadIds: string[],
): Promise<void> {
  await Promise.all(threadIds.map((threadId) => cancelRemoteGeneration(backend, logger, threadId)));
}

/**
 * Stop everything this extension has running, locally and on the backend.
 *
 * Each stage is best effort and the remote stop is unconditional. They used to
 * run as one unbroken sequence, so the first stage that threw — the runtime
 * studio, whenever its run had already ended locally — took the backend cancel
 * down with it, and the run the user asked to stop went on running on the
 * server, holding the slot against their next prompt.
 */
export async function cancelEverything(input: {
  readonly backend: BackendClient;
  readonly generations: { cancelAll: () => void };
  readonly logger: OutputLogger;
  readonly runtimeStudio: { cancel: () => Promise<void> };
  readonly threadIds: () => string[];
}): Promise<void> {
  await stopBestEffort('runtime studio', () => input.runtimeStudio.cancel(), input.logger);
  await stopBestEffort(
    'local generations',
    () => {
      input.generations.cancelAll();
      return Promise.resolve();
    },
    input.logger,
  );
  await cancelRemoteGenerations(input.backend, input.logger, input.threadIds());
}

export async function cancelCoordinator(input: {
  readonly requestId?: string;
  readonly backend: BackendClient;
  readonly logger: OutputLogger;
  readonly generations: { cancel(requestId: string): boolean; cancelAll(): void };
  readonly threads: { take(requestId: string): string | null; takeAll(): string[] };
  readonly connection: { cancelConnection(): Promise<boolean> };
  readonly approvals: { cancelCurrent(): void };
  readonly runtimeStudio: { cancel(): Promise<void> };
  /** A run resumed at startup is in neither queue; it is stopped here. */
  readonly recovery?: { cancel(requestId: string): boolean };
}): Promise<void> {
  if (input.requestId !== undefined) {
    if (input.recovery?.cancel(input.requestId) === true) return;
    return cancelTargetGeneration(
      () => input.generations.cancel(input.requestId ?? ''),
      () => input.threads.take(input.requestId ?? ''),
      input.backend,
      input.logger,
    );
  }
  if (await input.connection.cancelConnection()) return;
  input.approvals.cancelCurrent();
  await cancelEverything({
    backend: input.backend,
    generations: input.generations,
    logger: input.logger,
    runtimeStudio: input.runtimeStudio,
    threadIds: () => input.threads.takeAll(),
  });
}

async function stopBestEffort(
  stage: string,
  stop: () => Promise<void>,
  logger: OutputLogger,
): Promise<void> {
  try {
    await stop();
  } catch (error: unknown) {
    logger.warn(`ClawAI could not stop the ${stage} cleanly.`, error);
  }
}

export function cancelTargetGeneration(
  cancel: () => boolean,
  takeThread: () => string | null,
  backend: BackendClient,
  logger: OutputLogger,
): Promise<void> {
  cancel();
  return cancelRemoteGeneration(backend, logger, takeThread());
}

/**
 * Which queue an agent run belongs to.
 *
 * Runtime runs are keyed per conversation: a second prompt in the same
 * conversation waits for the first, while other conversations run beside it up
 * to the user's `clawAI.chat.maxConcurrentRuns`. A run without a conversation
 * yet is keyed by its session. The legacy lane is keyed the same way as before.
 */
export function agentConcurrencyKey(
  state: ExtensionState,
  sessionId: string,
  threadId?: string,
): string {
  return state.snapshot.runtime.protocolSelection.mode === 'runtime-v2'
    ? runtimeConcurrencyKey(threadId ?? sessionId)
    : generationConcurrencyKey(sessionId, threadId);
}

/**
 * How many generations may be active at once: the user's
 * `clawAI.chat.maxConcurrentRuns` capped by the server's announced limit on
 * Runtime V2, the old fixed capacity on the legacy lane.
 */
export function generationCapacity(state: ExtensionState): number {
  const setting = userSetting('chat.maxConcurrentRuns', z.number(), DEFAULT_CONCURRENT_RUNS);
  const selection = state.snapshot.runtime.protocolSelection;
  return selection.mode === 'runtime-v2'
    ? effectiveRunLimit(setting, selection.descriptor.limits.maxActiveRuns)
    : MAX_ACTIVE_GENERATIONS;
}
