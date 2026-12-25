import { randomUUID } from 'node:crypto';

import * as vscode from 'vscode';

import { fetchCreditWallet } from '../backend/credit-wallet-client';
import { deriveConversationSubject } from '../core/chat-session';

import { currentModelSelection } from './agent-coordinator-prompts';
import { ChatService } from './chat-service';
import { runGoalCheck } from './goal-mode-check';
import { goalFreeSpendText } from './goal-mode-wording';
import { GOAL_MODE_SIDEBAR_SESSION } from './goal-mode.constants';

import type { ExtensionSnapshot } from '../core/extension-state';
import type { GoalSpendReading } from '../core/goal-spend.types';
import type { FeatureHost } from './feature-host.types';
import type {
  GoalConversation,
  GoalModeRunnerPorts,
  GoalOrigin,
  GoalTurnOutcome,
} from './goal-mode-runner.types';

function isQueued(snapshot: ExtensionSnapshot, requestId: string): boolean {
  const { active, pending } = snapshot.generationQueue;
  return [...active, ...pending].some(({ id }) => id === requestId);
}

/**
 * Cancels this request when the goal is interrupted.
 *
 * An interrupt can land while the run is still being prepared and is in no
 * queue yet, where a cancel finds nothing. The queue is watched as well, so
 * the run is cancelled as soon as it does appear.
 */
function cancelWithSignal(host: FeatureHost, requestId: string, signal: AbortSignal): () => void {
  let caught = false;
  const cancel = (): void => {
    caught ||= isQueued(host.state.snapshot, requestId);
    host.coordinator.cancel(requestId).catch((error: unknown) => {
      host.logger.warn('Goal mode could not cancel its run.', error);
    });
  };
  signal.addEventListener('abort', cancel, { once: true });
  const unsubscribe = host.state.subscribe((snapshot) => {
    if (caught || !signal.aborted || !isQueued(snapshot, requestId)) return;
    caught = true;
    queueMicrotask(cancel);
  });
  return () => {
    signal.removeEventListener('abort', cancel);
    unsubscribe();
  };
}

/**
 * How the turn ended, from the run ledger. A run that is still "running" once
 * its request has settled was stopped by the user, so it is not started again.
 */
function outcomeSince(
  before: ReadonlySet<string>,
  { lastError, runtime }: ExtensionSnapshot,
): GoalTurnOutcome {
  const runId = runtime.runOrder.filter((id) => !before.has(id)).at(-1);
  const status = runId === undefined ? undefined : runtime.runs[runId]?.status;
  if (status === 'completed') return 'completed';
  return status === 'failed' || lastError !== undefined ? 'failed' : 'ended';
}

/** One ordinary agent run in this conversation, and how it ended. Specs use it too. */
export async function runGoalTurn(
  host: FeatureHost,
  prompt: string,
  conversation: GoalConversation,
  signal: AbortSignal,
): Promise<GoalTurnOutcome> {
  const requestId = randomUUID();
  const before = new Set(host.state.snapshot.runtime.runOrder);
  const release = cancelWithSignal(host, requestId, signal);
  try {
    await host.coordinator.runAgent({
      admission: host.coordinator.captureAdmission(conversation.threadId),
      content: prompt,
      contextMode: 'none',
      requestId,
      sessionId: conversation.sessionId,
    });
  } finally {
    release();
  }
  return outcomeSince(before, host.state.snapshot);
}

/**
 * The conversation the goal works in: the one it was started from, or a new
 * one. The thread is made before the first turn, so that every later turn
 * joins it instead of opening another.
 */
export async function openGoalConversation(
  host: FeatureHost,
  statement: string,
  { sessionId, threadId: held }: GoalOrigin,
): Promise<GoalConversation> {
  const inSidebar = sessionId === GOAL_MODE_SIDEBAR_SESSION;
  if (!inSidebar && held !== undefined && host.chatView.holdsThread(held)) {
    return { sessionId, threadId: held };
  }
  const models = [...host.state.snapshot.models];
  const { model, provider, routingMode } = currentModelSelection(host.configuration.read(), models);
  const threadId = await new ChatService(host.backend()).createThread({
    content: statement,
    routingMode,
    ...(provider === undefined ? {} : { provider }),
    ...(model === undefined ? {} : { model }),
  });
  if (inSidebar) {
    const opened = await host.chatView.revealThread(threadId, deriveConversationSubject(statement));
    return { sessionId: opened, threadId };
  }
  await host.chatView.titleSessionFromPrompt(sessionId, statement);
  await host.chatView.updateSession(sessionId, { threadId });
  await host.coordinator.openThread({ sessionId, threadId });
  return { sessionId, threadId };
}

async function readSpend(host: FeatureHost): Promise<GoalSpendReading> {
  const backend = host.backend();
  const [usage, wallet] = await Promise.all([
    backend.getUsage(),
    fetchCreditWallet(backend.usageRequest),
  ]);
  const tokens = { used: usage.month.used, periodKey: usage.month.periodKey };
  if (wallet === undefined) return { tokens };
  const { grantMicroUsd, periodKey, purchasedMicroUsd } = wallet;
  return { tokens, wallet: { grantMicroUsd, periodKey, purchasedMicroUsd } };
}

/** Nothing is charged for this account, or the chosen model is included in its plan. */
async function goalCostsNothing(host: FeatureHost): Promise<boolean> {
  const wallet = await fetchCreditWallet(host.backend().usageRequest);
  // With no wallet read the token count holds the limit, so nothing is promised.
  if (wallet === undefined) return false;
  if (!wallet.meteringEnabled || wallet.adminBypass) return true;
  const models = [...host.state.snapshot.models];
  const { model, provider } = currentModelSelection(host.configuration.read(), models);
  return models.some(
    (entry) =>
      entry.provider === provider && entry.model === model && entry.coveredByAllowance === true,
  );
}

async function announceFreeSpend(host: FeatureHost): Promise<void> {
  try {
    if (await goalCostsNothing(host)) {
      void vscode.window.showInformationMessage(goalFreeSpendText());
    }
  } catch (error: unknown) {
    host.logger.warn('Goal mode could not tell whether this goal costs anything.', error);
  }
}

/** The goal loop's ports onto the running extension. */
export function goalModePorts(host: FeatureHost): Omit<GoalModeRunnerPorts, 'publish'> {
  return {
    openConversation: (statement, origin) => openGoalConversation(host, statement, origin),
    runTurn: (prompt, conversation, signal) => runGoalTurn(host, prompt, conversation, signal),
    runCheck: (command, signal) => runGoalCheck(host, command, signal),
    readSpend: () => readSpend(host),
    announceFreeSpend: () => announceFreeSpend(host),
    failed: (error) => {
      host.logger.warn('Goal mode could not finish a step.', error);
    },
  };
}
