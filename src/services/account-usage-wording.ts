import * as vscode from 'vscode';

import { creditSummary, formatMicroUsd, formatResetDate } from '../core/account-usage';

import type { Usage } from '../backend/contracts';
import type { CreditWallet } from '../backend/credit-wallet.types';
import type { AccountUsageRow } from './account-usage-wording.types';

function windowValue(window: Usage['day'], number: Intl.NumberFormat): string {
  const used = number.format(window.used);
  return window.limit === null
    ? vscode.l10n.t('{0}, no limit', used)
    : vscode.l10n.t('{0} of {1}', used, number.format(window.limit));
}

function creditValue(wallet: CreditWallet, locale: string): string {
  const credit = creditSummary(wallet);
  if (credit.kind === 'admin') return vscode.l10n.t('Unlimited (administrator)');
  if (credit.kind === 'unmetered') return vscode.l10n.t('Not metered');
  if (credit.kind === 'none') return vscode.l10n.t('No connector credit on this plan');
  return vscode.l10n.t(
    '{0} left; {1} of {2} used this month',
    formatMicroUsd(credit.availableMicroUsd, locale),
    formatMicroUsd(credit.usedMicroUsd, locale),
    formatMicroUsd(credit.grantMicroUsd, locale),
  );
}

function freeValue(allowance: NonNullable<CreditWallet['freeAllowance']>, locale: string): string {
  const parts = [
    allowance.limit === null
      ? vscode.l10n.t('{0} used', String(allowance.used))
      : vscode.l10n.t('{0} of {1} used', String(allowance.used), String(allowance.limit)),
  ];
  const percent = allowance.meterUsedPercent;
  if (percent !== null && percent !== undefined) {
    parts.push(vscode.l10n.t('{0}% of free credit used', String(percent)));
  }
  const resets = formatResetDate(allowance.resetsAt, locale);
  if (resets !== undefined) parts.push(vscode.l10n.t('resets {0}', resets));
  return parts.join(' · ');
}

function numberFormat(locale: string): Intl.NumberFormat {
  try {
    return new Intl.NumberFormat(locale);
  } catch {
    return new Intl.NumberFormat();
  }
}

/** The rows in the editor's display language, for the panel and the status bar tooltip. */
export function editorAccountUsageRows(snapshot: {
  readonly usage: Usage | undefined;
  readonly wallet?: CreditWallet | undefined;
}): AccountUsageRow[] {
  if (snapshot.usage === undefined) return [];
  return accountUsageRows(snapshot.usage, snapshot.wallet, vscode.env.language);
}

/**
 * The numbers the web billing page shows, as translated rows: the day, week and
 * month token windows, then the connector credit and the free requests when the
 * server reports a wallet. Empty before the first account refresh.
 */
export function accountUsageRows(
  usage: Usage | undefined,
  wallet: CreditWallet | undefined,
  locale: string,
): AccountUsageRow[] {
  if (usage === undefined) return [];
  const number = numberFormat(locale);
  const rows = [
    { label: vscode.l10n.t('Tokens today'), value: windowValue(usage.day, number) },
    { label: vscode.l10n.t('Tokens this week'), value: windowValue(usage.week, number) },
    { label: vscode.l10n.t('Tokens this month'), value: windowValue(usage.month, number) },
  ];
  if (wallet === undefined) return rows;
  rows.push({ label: vscode.l10n.t('Connector credit'), value: creditValue(wallet, locale) });
  const free = wallet.freeAllowance;
  if (free !== null && free !== undefined) {
    rows.push({ label: vscode.l10n.t('Free requests'), value: freeValue(free, locale) });
  }
  return rows;
}
