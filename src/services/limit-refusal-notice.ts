import * as vscode from 'vscode';

import { limitRefusalMessage } from '../backend/limit-refusal-messages';
import { billingPageUrl } from '../core/billing-link';
import { limitRefusal } from '../core/limit-refusal';

import { ConfigurationService } from './configuration-service';

import type { LimitAction } from '../core/limit-refusal.types';

/** The connection settings are machine scoped, so a repository cannot redirect the billing link. */
function configuredFrontendUrl(): string | undefined {
  return new ConfigurationService().read().frontendUrl;
}

function actionLabels(action: LimitAction): string[] {
  const upgrade = vscode.l10n.t('Upgrade plan');
  const credit = vscode.l10n.t('Add credit');
  if (action === 'upgrade') return [upgrade];
  if (action === 'top-up') return [credit];
  return action === 'upgrade-or-top-up' ? [upgrade, credit] : [];
}

/**
 * A markdown link to the billing page, for the surfaces that render markdown
 * (the chat participant). Nothing for a code that buying would not clear.
 */
export function limitBillingLink(
  code: string | undefined,
  frontendUrl: string | undefined,
): string | undefined {
  const refusal = limitRefusal(code);
  const page = frontendUrl === undefined ? undefined : billingPageUrl(frontendUrl);
  if (refusal === undefined || page === undefined) return undefined;
  const [label] = actionLabels(refusal.action);
  return label === undefined ? undefined : `[${label}](${page})`;
}

async function offer(message: string, labels: string[], page: string): Promise<void> {
  const choice = await vscode.window.showWarningMessage(message, ...labels);
  if (choice !== undefined) await vscode.env.openExternal(vscode.Uri.parse(page, true));
}

/**
 * The upgrade or top-up button for a limit refusal, opening the web app's billing
 * page. Returns whether a notification was raised: nothing is offered for a code
 * that is not a limit, or one that buying would not clear. It never throws and
 * never blocks the caller on the person's answer.
 */
export function offerLimitAction(
  code: string | undefined,
  frontendUrl: () => string | undefined = configuredFrontendUrl,
): boolean {
  const refusal = limitRefusal(code);
  const message = limitRefusalMessage(code);
  if (refusal === undefined || message === undefined || refusal.action === 'none') return false;
  try {
    const configured = frontendUrl();
    const page = configured === undefined ? undefined : billingPageUrl(configured);
    if (page === undefined) return false;
    void offer(message, actionLabels(refusal.action), page).catch(() => undefined);
    return true;
  } catch {
    // The message is already shown where the request failed; the button is extra.
    return false;
  }
}
