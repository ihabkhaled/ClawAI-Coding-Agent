import * as vscode from 'vscode';

import { fetchCreditWallet } from '../backend/credit-wallet-client';
import { successorModelKey } from '../core/retired-models';

import type { BackendClient } from '../backend/backend-client';
import type { AccountEpoch } from '../core/account-epoch';
import type { ExtensionState } from '../core/extension-state';
import type { ConfigurationService } from './configuration-service';
import type { ModelService } from './model-service';

function beginRefresh(epoch?: AccountEpoch): number | undefined {
  epoch?.invalidate();
  return epoch?.capture();
}

function isRefreshCurrent(epoch: AccountEpoch | undefined, value: number | undefined): boolean {
  return epoch === undefined || (value !== undefined && epoch.isCurrent(value));
}

export async function refreshConversationData(
  backend: BackendClient,
  historyLimit: number,
  state: ExtensionState,
  accountEpoch: AccountEpoch,
  signal?: AbortSignal,
  refreshEpoch?: AccountEpoch,
): Promise<void> {
  const epoch = accountEpoch.capture();
  const refresh = beginRefresh(refreshEpoch);
  const [history, usage, wallet] = await Promise.all([
    backend.listThreads(historyLimit),
    backend.getUsage(),
    fetchCreditWallet(backend.usageRequest),
  ]);
  if (
    signal?.aborted === true ||
    !accountEpoch.isCurrent(epoch) ||
    !isRefreshCurrent(refreshEpoch, refresh) ||
    !state.snapshot.connected
  ) {
    return;
  }
  state.update({ history, usage, wallet });
}

/** Which account the numbers belong to; nothing while signed out. */
function usageAccount(state: ExtensionState): string | undefined {
  const { connected, backendUrl, user } = state.snapshot;
  return connected ? `${backendUrl}|${user?.id ?? ''}` : undefined;
}

/** The usage and wallet alone: after a run, and when the window gets focus. */
export async function refreshAccountUsage(
  backend: BackendClient,
  state: ExtensionState,
): Promise<void> {
  const account = usageAccount(state);
  if (account === undefined) return;
  const [usage, wallet] = await Promise.all([
    backend.getUsage(),
    fetchCreditWallet(backend.usageRequest),
  ]);
  // Another account, server or a sign-out meanwhile: these numbers are not theirs.
  if (usageAccount(state) !== account) return;
  state.update({ usage, wallet });
}

/** The offered replacement of a picked model that is missing because its provider retired it. */
function retiredPickSuccessor(
  routingMode: string,
  selectedModel: string,
  listed: (key: string) => boolean,
): string | undefined {
  if (routingMode !== 'MANUAL_MODEL' || listed(selectedModel)) return undefined;
  const successor = successorModelKey(selectedModel);
  return successor !== undefined && listed(successor) ? successor : undefined;
}

export async function refreshAgentData(
  backend: BackendClient,
  configuration: ConfigurationService,
  modelService: ModelService,
  state: ExtensionState,
  accountEpoch: AccountEpoch,
  refreshEpoch?: AccountEpoch,
): Promise<void> {
  const epoch = accountEpoch.capture();
  const refresh = beginRefresh(refreshEpoch);
  const settings = configuration.read();
  const [models, usage, history, organizationPolicy, wallet] = await Promise.all([
    modelService.refresh(),
    backend.getUsage(),
    backend.listThreads(settings.historyLimit),
    // Fetched with the rest of the account data rather than on demand: a policy
    // consulted lazily is a policy that has not applied yet the first time it
    // matters.
    backend.getOrganizationPolicy(),
    fetchCreditWallet(backend.usageRequest),
  ]);
  if (
    !accountEpoch.isCurrent(epoch) ||
    !isRefreshCurrent(refreshEpoch, refresh) ||
    !state.snapshot.connected
  ) {
    return;
  }
  const current = configuration.read();
  const { routingMode } = current;
  const listed = (key: string): boolean => models.catalog.some((model) => model.key === key);
  const successor = retiredPickSuccessor(routingMode, current.selectedModel, listed);
  const moved: string[] = [];
  if (successor !== undefined) {
    await configuration.selectManual(successor);
    if (!accountEpoch.isCurrent(epoch) || !isRefreshCurrent(refreshEpoch, refresh)) return;
    moved.push(
      vscode.l10n.t(
        'Your model {0} was retired by its provider. You are now on {1}.',
        current.selectedModel,
        successor,
      ),
    );
  }
  const selectedModel = successor ?? current.selectedModel;
  // Any other missing pick is kept, never swapped for automatic: that could spend money on a
  // model the user did not choose. Sending with it is refused until they pick.
  const gone = routingMode === 'MANUAL_MODEL' && selectedModel !== '' && !listed(selectedModel);
  const goneWarning = vscode.l10n.t(
    'Your picked model {0} is not available now. Pick another model: nothing is sent to a different one.',
    selectedModel,
  );
  state.update({
    backendStatus: 'connected',
    connected: true,
    entitlements: models.entitlements,
    history,
    modelWarnings: [...models.warnings, ...moved, ...(gone ? [goneWarning] : [])],
    models: models.catalog,
    organizationPolicy,
    routingMode,
    selectedModel,
    usage,
    wallet,
  });
}

/**
 * A conversation refresh bound to collaborators that are read at call time.
 *
 * Read late rather than captured, because the history limit is a setting the
 * user can change under a long-lived coordinator, and a refresher holding the
 * value from construction would quietly go on using the old one.
 */
export function conversationRefresher(
  parts: () => {
    backend: BackendClient;
    historyLimit: number;
    state: ExtensionState;
    accountEpoch: AccountEpoch;
    refreshEpoch: AccountEpoch;
  },
): (signal?: AbortSignal) => Promise<void> {
  return async (signal) => {
    const current = parts();
    await refreshConversationData(
      current.backend,
      current.historyLimit,
      current.state,
      current.accountEpoch,
      signal,
      current.refreshEpoch,
    );
  };
}
