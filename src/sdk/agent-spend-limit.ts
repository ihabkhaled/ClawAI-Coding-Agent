import { headlessExitCode } from '../core/headless-outcome';
import { accountSpendReader, createSpendGuard } from '../headless/spend-guard';
import { SPEND_MAX_USD } from '../headless/spend-guard.constants';
import { accountTokenRateReader } from '../headless/spend-rate';

import { AGENT_SDK_DEFAULTS } from './agent-sdk.constants';

import type { AgentConfig, AgentResult, AgentRunCallOptions } from './create-agent.types';

const UNREADABLE =
  'The account spend could not be read, so maxSpendUsd cannot be kept. Nothing was started.';

/** A limit that is not a positive amount in dollars is refused before any run starts. */
function limitMicroUsd(maxSpendUsd: number): number {
  if (!Number.isFinite(maxSpendUsd) || maxSpendUsd <= 0 || maxSpendUsd > SPEND_MAX_USD) {
    throw new RangeError(
      `maxSpendUsd must be an amount above 0 and at most ${String(SPEND_MAX_USD)} dollars.`,
    );
  }
  return Math.round(maxSpendUsd * 1_000_000);
}

/**
 * Holds a run to `maxSpendUsd`, the same way the command line holds `--max-spend`.
 *
 * It reads the account's own figures before the run and while it lasts, and ends
 * the run as `exhausted` (exit 5) once the account has spent that much since the
 * start. The last model turn can pass the limit, because a cost is seen only
 * after the server books it. Figures that cannot be read stop the run too: an
 * unknown spend is not zero. With no limit given the run is left alone.
 */
export async function withSpendLimit(
  config: Pick<AgentConfig, 'auth' | 'backendUrl' | 'model' | 'provider' | 'fallbackModels'>,
  options: AgentRunCallOptions,
  run: (options: AgentRunCallOptions) => Promise<AgentResult>,
): Promise<AgentResult> {
  if (options.maxSpendUsd === undefined) return run(options);
  const limit = limitMicroUsd(options.maxSpendUsd);
  const backendUrl = config.backendUrl ?? AGENT_SDK_DEFAULTS.backendUrl;
  const microUsdPerToken = await accountTokenRateReader(
    backendUrl,
    config.auth,
  )(
    config.model === undefined
      ? []
      : [{ provider: config.provider, model: config.model }, ...(config.fallbackModels ?? [])],
  );
  const guard = createSpendGuard({
    limitMicroUsd: limit,
    read: accountSpendReader(backendUrl, config.auth),
    microUsdPerToken,
  });
  try {
    await guard.begin();
  } catch {
    return {
      outcome: 'failed',
      exitCode: headlessExitCode('failed'),
      toolCalls: 0,
      deniedCalls: 0,
      text: '',
      error: UNREADABLE,
    };
  }
  const controller = new AbortController();
  const stopWatching = guard.watch(() => {
    controller.abort();
  });
  const signal =
    options.signal === undefined
      ? controller.signal
      : AbortSignal.any([options.signal, controller.signal]);
  try {
    const result = await run({ ...options, signal });
    const reason = guard.tripped();
    if (
      reason === undefined ||
      options.signal?.aborted === true ||
      result.outcome === 'completed'
    ) {
      return result;
    }
    return {
      ...result,
      outcome: 'exhausted',
      exitCode: headlessExitCode('exhausted'),
      error: reason,
    };
  } finally {
    stopWatching();
  }
}
