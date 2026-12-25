import { AGENT_SDK_DEFAULTS } from '../sdk/agent-sdk.constants';

import { accountSpendReader, createSpendGuard } from './spend-guard';
import { accountTokenRateReader } from './spend-rate';

import type { AgentAuth } from '../sdk/create-agent.types';
import type { HeadlessInvocation } from './headless-args.types';
import type { HeadlessContext } from './headless-context.types';
import type { SpendGuard } from './spend-guard.types';

/**
 * The guard behind `--max-spend`, with its first reading taken. `undefined` when
 * no limit was asked for; a string when the account cannot be read, because a
 * limit that cannot be kept must stop the run before it starts.
 */
export async function startSpendGuard(
  invocation: HeadlessInvocation,
  auth: AgentAuth,
  context: Pick<HeadlessContext, 'readSpend' | 'readTokenRate'>,
): Promise<SpendGuard | string | undefined> {
  if (invocation.maxSpendMicroUsd === undefined) return undefined;
  const backendUrl = invocation.backendUrl ?? AGENT_SDK_DEFAULTS.backendUrl;
  const read = context.readSpend ?? accountSpendReader(backendUrl, auth);
  // A caller that replaces the account read asks no server for a price either.
  const readRate =
    context.readTokenRate ??
    (context.readSpend === undefined ? accountTokenRateReader(backendUrl, auth) : undefined);
  const microUsdPerToken = await readRate?.(
    invocation.model === undefined
      ? []
      : [{ model: invocation.model }, ...(invocation.fallbackModels ?? [])],
  );
  const guard = createSpendGuard({
    limitMicroUsd: invocation.maxSpendMicroUsd,
    read,
    microUsdPerToken,
  });
  try {
    await guard.begin();
  } catch {
    return 'The account spend could not be read, so --max-spend cannot be kept. Nothing was started.';
  }
  return guard;
}
