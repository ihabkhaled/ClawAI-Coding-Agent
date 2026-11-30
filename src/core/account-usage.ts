import {
  CREDIT_BALANCE_DIGITS,
  CREDIT_CURRENCY,
  CREDIT_PRECISE_DIGITS,
  CREDIT_PRECISE_THRESHOLD_MICRO_USD,
  MICRO_USD_DECIMALS,
} from './account-usage.constants';

import type { CreditFigures, CreditSummary } from './account-usage.types';

/** The same precedence as the web: administrator, metering off, no credit, then the balance. */
export function creditSummary(wallet: CreditFigures): CreditSummary {
  if (wallet.adminBypass) return { kind: 'admin' };
  if (!wallet.meteringEnabled) return { kind: 'unmetered' };
  if (wallet.periodGrantMicroUsd <= 0 && wallet.purchasedMicroUsd <= 0) return { kind: 'none' };
  return {
    kind: 'balance',
    availableMicroUsd: wallet.availableMicroUsd,
    usedMicroUsd: Math.max(wallet.periodGrantMicroUsd - wallet.grantMicroUsd, 0),
    grantMicroUsd: wallet.periodGrantMicroUsd,
  };
}

/** Rounds half up on whole micro-dollars, so no float error moves a cent. */
function decimalText(microUsd: number, digits: number): string {
  const absolute = BigInt(Math.abs(Math.trunc(microUsd)));
  const divisor = 10n ** BigInt(MICRO_USD_DECIMALS - digits);
  const scaled = (absolute + divisor / 2n) / divisor;
  const unit = 10n ** BigInt(digits);
  const fraction = (scaled % unit).toString().padStart(digits, '0');
  return `${microUsd < 0 ? '-' : ''}${(scaled / unit).toString()}.${fraction}`;
}

/** Money as the web billing page writes it: two decimals, four below one cent. */
export function formatMicroUsd(microUsd: number, locale: string): string {
  const absolute = Math.abs(Math.trunc(microUsd));
  const precise = absolute > 0 && absolute < CREDIT_PRECISE_THRESHOLD_MICRO_USD;
  const digits = precise ? CREDIT_PRECISE_DIGITS : CREDIT_BALANCE_DIGITS;
  const decimal = decimalText(microUsd, digits);
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: CREDIT_CURRENCY,
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }).format(Number(decimal));
  } catch {
    return `${decimal} ${CREDIT_CURRENCY}`;
  }
}

/** A medium date in the reader's locale; nothing for a value that is not a date. */
export function formatResetDate(resetsAt: string, locale: string): string | undefined {
  const parsed = new Date(resetsAt);
  if (Number.isNaN(parsed.getTime())) return undefined;
  const options: Intl.DateTimeFormatOptions = { dateStyle: 'medium', timeZone: 'UTC' };
  try {
    return new Intl.DateTimeFormat(locale, options).format(parsed);
  } catch {
    return parsed.toISOString().slice(0, 10);
  }
}
