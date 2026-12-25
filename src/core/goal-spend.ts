import type { GoalSpendCounter, GoalSpendMeter, GoalSpendReading } from './goal-spend.types';

function counter(value: number, periodKey: string): GoalSpendCounter {
  return { base: value, carried: 0, last: value, periodKey };
}

function counted(value: GoalSpendCounter): number {
  return value.carried + Math.max(0, value.last - value.base);
}

/** A new month keeps what was counted and starts again from `baseAfterReset`. */
function advance(
  current: GoalSpendCounter,
  value: number,
  periodKey: string,
  baseAfterReset: number,
): GoalSpendCounter {
  if (periodKey === current.periodKey) return { ...current, last: value };
  return { base: baseAfterReset, carried: counted(current), last: value, periodKey };
}

/** Purchased credit has no month. A rise in the balance is a top-up, never money unspent. */
function advancePurchased(current: GoalSpendCounter, value: number): GoalSpendCounter {
  const toppedUp = Math.min(0, value - current.last);
  return { ...current, base: current.base + toppedUp, last: value };
}

export function startGoalSpendMeter(reading: GoalSpendReading): GoalSpendMeter {
  const tokens = counter(reading.tokens.used, reading.tokens.periodKey);
  if (reading.wallet === undefined) return { tokens };
  const { grantMicroUsd, periodKey, purchasedMicroUsd } = reading.wallet;
  return {
    tokens,
    wallet: {
      grant: counter(-grantMicroUsd, periodKey),
      purchased: counter(-purchasedMicroUsd, ''),
    },
  };
}

/**
 * Moves the meter to a new reading, or `undefined` when the reading cannot be
 * compared with the first one because the wallet appeared or went away. The
 * caller treats that as an unreadable spend and stops, never as zero.
 */
export function advanceGoalSpendMeter(
  meter: GoalSpendMeter,
  reading: GoalSpendReading,
): GoalSpendMeter | undefined {
  if ((meter.wallet === undefined) !== (reading.wallet === undefined)) return undefined;
  const tokens = advance(meter.tokens, reading.tokens.used, reading.tokens.periodKey, 0);
  if (meter.wallet === undefined || reading.wallet === undefined) return { tokens };
  const grant = -reading.wallet.grantMicroUsd;
  return {
    tokens,
    wallet: {
      grant: advance(meter.wallet.grant, grant, reading.wallet.periodKey, grant),
      purchased: advancePurchased(meter.wallet.purchased, -reading.wallet.purchasedMicroUsd),
    },
  };
}

/** Tokens used since the meter started. */
export function goalSpendTokens(meter: GoalSpendMeter): number {
  return counted(meter.tokens);
}

/** Connector credit actually spent since the meter started, in micro-USD. */
export function goalSpendCreditMicroUsd(meter: GoalSpendMeter): number {
  return meter.wallet === undefined
    ? 0
    : counted(meter.wallet.grant) + counted(meter.wallet.purchased);
}

/**
 * What goal mode counts against its limit: the credit taken where a wallet was
 * read, else the token count, so a paid goal always has a limit.
 */
export function goalSpentMicroUsd(meter: GoalSpendMeter): number {
  return meter.wallet === undefined ? goalSpendMicroUsd(meter) : goalSpendCreditMicroUsd(meter);
}

/**
 * The tokens used when the account reports no cost for them, else `undefined`.
 * Tokens are a count, not money: what they cost is unknown, never worked out here.
 */
export function goalSpendUnpricedTokens(meter: GoalSpendMeter): number | undefined {
  const tokens = goalSpendTokens(meter);
  return tokens > 0 && goalSpentMicroUsd(meter) === 0 ? tokens : undefined;
}

/**
 * Micro-USD used since the meter started: the tokens at `microUsdPerToken`, or
 * the credit spent when that is larger. A request on connector credit is counted
 * in the tokens as well, so adding them would count it twice. With no price the
 * count is one micro-USD per token, which is strict for every model listed at a
 * dollar per million tokens or less.
 */
export function goalSpendMicroUsd(meter: GoalSpendMeter, microUsdPerToken = 1): number {
  return Math.max(
    Math.ceil(goalSpendTokens(meter) * microUsdPerToken),
    goalSpendCreditMicroUsd(meter),
  );
}
