import { usageSchema, type Usage } from '../backend/contracts';
import { CREDIT_WALLET_PATH } from '../backend/credit-wallet-client.constants';
import { creditWalletSchema } from '../backend/credit-wallet-client.schema';
import { creditSummary, formatMicroUsd, formatResetDate } from '../core/account-usage';
import { billingPageForBackend } from '../core/billing-link';
import { headlessExitCode, outcomeFromError } from '../core/headless-outcome';
import { redactText } from '../core/redaction';
import { AGENT_SDK_DEFAULTS } from '../sdk/agent-sdk.constants';

import { ACCOUNT_USAGE_PATH, CLI_LOCALE } from './headless-account-usage.constants';
import { HeadlessTransport } from './headless-transport';

import type { CreditWallet } from '../backend/credit-wallet.types';
import type { AgentAuth } from '../sdk/create-agent.types';
import type { HeadlessEnvironment, HeadlessIo, HeadlessListModels } from './headless-args.types';

function windowText(name: string, window: Usage['day']): string {
  const used = String(window.used);
  return window.limit === null
    ? `${name}: ${used}, no limit`
    : `${name}: ${used} of ${String(window.limit)}`;
}

function creditText(wallet: CreditWallet): string {
  const credit = creditSummary(wallet);
  if (credit.kind === 'admin') return 'Unlimited (administrator)';
  if (credit.kind === 'unmetered') return 'Not metered';
  if (credit.kind === 'none') return 'No connector credit on this plan';
  const money = (value: number): string => formatMicroUsd(value, CLI_LOCALE);
  return `${money(credit.availableMicroUsd)} left; ${money(credit.usedMicroUsd)} of ${money(credit.grantMicroUsd)} used this month`;
}

function freeText(allowance: NonNullable<CreditWallet['freeAllowance']>): string {
  const limit = allowance.limit === null ? '' : ` of ${String(allowance.limit)}`;
  const percent = allowance.meterUsedPercent;
  const resets = formatResetDate(allowance.resetsAt, CLI_LOCALE);
  return [
    `${String(allowance.used)}${limit} used`,
    percent === null || percent === undefined ? '' : `${String(percent)}% of free credit used`,
    resets === undefined ? '' : `resets ${resets}`,
  ]
    .filter((part) => part.length > 0)
    .join(' · ');
}

/** The account numbers as lines, with the billing page when the server's address gives one. */
export function accountUsageText(
  usage: Usage,
  wallet: CreditWallet | undefined,
  backendUrl: string,
): string {
  const free = wallet?.freeAllowance;
  const page = billingPageForBackend(backendUrl);
  return [
    windowText('Tokens today', usage.day),
    windowText('Tokens this week', usage.week),
    windowText('Tokens this month', usage.month),
    ...(wallet === undefined ? [] : [`Connector credit: ${creditText(wallet)}`]),
    ...(free === null || free === undefined ? [] : [`Free requests: ${freeText(free)}`]),
    ...(page === undefined ? [] : [`Billing: ${page}`]),
  ].join('\n');
}

/** The wallet, or nothing from a server that does not report one. */
async function walletOf(
  transport: HeadlessTransport,
  token: string,
): Promise<CreditWallet | undefined> {
  try {
    return creditWalletSchema.parse(await transport.accountRead(token, CREDIT_WALLET_PATH));
  } catch {
    return undefined;
  }
}

/**
 * `--usage`: the same day, week and month tokens, connector credit and free
 * requests the web billing page shows. It starts no run and costs nothing.
 */
export async function runShowAccountUsage(
  request: HeadlessListModels,
  auth: AgentAuth | undefined,
  io: HeadlessIo,
  environment: HeadlessEnvironment,
): Promise<number> {
  if (auth === undefined) {
    io.stderr('No credential: set CLAW_TOKEN, or CLAW_EMAIL and CLAW_PASSWORD.\n');
    return headlessExitCode('unauthenticated');
  }
  const backendUrl =
    request.backendUrl ??
    environment.CLAW_BACKEND_URL ??
    environment.CLAW_LIVE_BACKEND_URL ??
    AGENT_SDK_DEFAULTS.backendUrl;
  const transport = new HeadlessTransport(backendUrl);
  try {
    const token = 'token' in auth ? auth.token : await transport.signIn(auth);
    const usage = usageSchema.parse(await transport.accountRead(token, ACCOUNT_USAGE_PATH));
    const wallet = await walletOf(transport, token);
    io.stdout(
      request.json
        ? `${JSON.stringify({ usage, ...(wallet === undefined ? {} : { wallet }) })}\n`
        : `${accountUsageText(usage, wallet, backendUrl)}\n`,
    );
    return 0;
  } catch (error) {
    const outcome = outcomeFromError(error, { aborted: false, signingIn: false });
    io.stderr(`${redactText(error instanceof Error ? error.message : 'Reading usage failed')}\n`);
    return headlessExitCode(outcome);
  }
}
