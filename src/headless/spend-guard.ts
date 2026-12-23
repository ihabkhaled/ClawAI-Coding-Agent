import { usageSchema } from '../backend/contracts';
import { CREDIT_WALLET_PATH } from '../backend/credit-wallet-client.constants';
import { creditWalletSchema } from '../backend/credit-wallet-client.schema';
import { formatMicroUsd } from '../core/account-usage';
import { advanceGoalSpendMeter, goalSpendMicroUsd, startGoalSpendMeter } from '../core/goal-spend';
import { adoptRefreshableSession } from '../sdk/session-credentials';

import { ACCOUNT_USAGE_PATH, CLI_LOCALE } from './headless-account-usage.constants';
import { HeadlessTransport } from './headless-transport';
import { RuntimeHttpError } from './runtime-http-error';
import {
  NO_WALLET_STATUSES,
  SPEND_MAX_FAILED_READS,
  SPEND_READ_INTERVAL_MS,
  SPEND_READ_TIMEOUT_MS,
} from './spend-guard.constants';

import type { GoalSpendMeter, GoalSpendReading } from '../core/goal-spend.types';
import type { AgentAuth } from '../sdk/create-agent.types';
import type { SpendGuard, SpendGuardOptions } from './spend-guard.types';

async function walletReading(
  transport: HeadlessTransport,
  token: string,
): Promise<GoalSpendReading['wallet']> {
  try {
    const wallet = creditWalletSchema.parse(await transport.accountRead(token, CREDIT_WALLET_PATH));
    const { grantMicroUsd, periodKey, purchasedMicroUsd } = wallet;
    return { grantMicroUsd, periodKey, purchasedMicroUsd };
  } catch (error) {
    // Any other failure is an unknown spend, never a missing wallet.
    if (error instanceof RuntimeHttpError && NO_WALLET_STATUSES.includes(error.status)) {
      return undefined;
    }
    throw error;
  }
}

/** Reads the account's own figures, the ones `--usage` prints, with the run's session. */
export function accountSpendReader(
  backendUrl: string,
  auth: AgentAuth,
): () => Promise<GoalSpendReading> {
  const transport = new HeadlessTransport(backendUrl);
  return async () => {
    adoptRefreshableSession(transport, auth);
    const token = 'token' in auth ? auth.token : await transport.signIn(auth);
    const usage = usageSchema.parse(await transport.accountRead(token, ACCOUNT_USAGE_PATH));
    const tokens = { used: usage.month.used, periodKey: usage.month.periodKey };
    const wallet = await walletReading(transport, token);
    return wallet === undefined ? { tokens } : { tokens, wallet };
  };
}

/** The transport retries for minutes, which is too long to be blind to the spend. */
async function inTime<T>(work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error('The account figures did not arrive in time.'));
    }, SPEND_READ_TIMEOUT_MS);
  });
  try {
    return await Promise.race([work, late]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Stops work that has cost more than the caller allowed.
 *
 * The event stream carries no cost, so the account is read instead: the same
 * meter goal mode uses in the editor. It counts everything the account spends in
 * that time, so other work makes it stop early, never late. It sees a cost only
 * after the server has booked it, so the last model turn can go over the limit.
 * Figures that cannot be read stop the work too: an unknown spend is not zero.
 */
export function createSpendGuard(options: SpendGuardOptions): SpendGuard {
  const limit = formatMicroUsd(options.limitMicroUsd, CLI_LOCALE);
  let meter: GoalSpendMeter | undefined;
  let reason: string | undefined;
  let failures = 0;
  let reading = false;

  const accept = (next: GoalSpendReading): void => {
    const advanced =
      meter === undefined ? startGoalSpendMeter(next) : advanceGoalSpendMeter(meter, next);
    if (advanced === undefined) {
      reason = 'Stopped: the account figures changed shape, so the spend is unknown.';
      return;
    }
    meter = advanced;
    const spent = goalSpendMicroUsd(advanced);
    if (spent >= options.limitMicroUsd) {
      reason = `Stopped: the account spent ${formatMicroUsd(spent, CLI_LOCALE)} since the start; --max-spend is ${limit}.`;
    }
  };

  const update = async (): Promise<void> => {
    if (reading || reason !== undefined) return;
    reading = true;
    try {
      accept(await inTime(options.read()));
      failures = 0;
    } catch {
      failures += 1;
      if (failures >= SPEND_MAX_FAILED_READS) {
        reason = 'Stopped: the account spend could not be read, so --max-spend could not be kept.';
      }
    } finally {
      reading = false;
    }
  };

  return {
    begin: async () => {
      accept(await options.read());
    },
    watch: (onTrip) => {
      let watching = true;
      const tick = async (): Promise<void> => {
        await update();
        if (!watching || reason === undefined) return;
        stop();
        onTrip();
      };
      const timer = setInterval(() => {
        void tick();
      }, options.intervalMs ?? SPEND_READ_INTERVAL_MS);
      timer.unref();
      const stop = (): void => {
        watching = false;
        clearInterval(timer);
      };
      return stop;
    },
    tripped: () => reason,
  };
}
