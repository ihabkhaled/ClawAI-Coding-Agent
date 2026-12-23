import { AGENT_SDK_DEFAULTS } from '../sdk/agent-sdk.constants';

import { accountSpendReader, createSpendGuard } from './spend-guard';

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
  context: Pick<HeadlessContext, 'readSpend'>,
): Promise<SpendGuard | string | undefined> {
  if (invocation.maxSpendMicroUsd === undefined) return undefined;
  const read =
    context.readSpend ??
    accountSpendReader(invocation.backendUrl ?? AGENT_SDK_DEFAULTS.backendUrl, auth);
  const guard = createSpendGuard({ limitMicroUsd: invocation.maxSpendMicroUsd, read });
  try {
    await guard.begin();
  } catch {
    return 'The account spend could not be read, so --max-spend cannot be kept. Nothing was started.';
  }
  return guard;
}
