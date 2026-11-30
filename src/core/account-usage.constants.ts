/** The wallet is held in US dollars; local prices are a display of the web app only. */
export const CREDIT_CURRENCY = 'USD';

export const MICRO_USD_DECIMALS = 6;

/** Below one cent a balance is shown with four decimals, as the web billing page does. */
export const CREDIT_PRECISE_THRESHOLD_MICRO_USD = 10_000;
export const CREDIT_BALANCE_DIGITS = 2;
export const CREDIT_PRECISE_DIGITS = 4;

export const USAGE_WINDOW_KEYS = ['day', 'week', 'month'] as const;
