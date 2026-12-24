import { headlessExitCode } from '../core/headless-outcome';
import { redactText } from '../core/redaction';

import { promptWithContext } from './agent-context';

import type { PrivateAbove } from '../headless/headless-main.types';
import type { AgentConfig, AgentResult, AgentRunCallOptions } from './create-agent.types';

/** The private files of the run: the user's globs, and where a sub-agent's folder stands. */
function privateOptionsOf(config: AgentConfig): {
  privateExclude: readonly string[] | undefined;
  privateAbove: PrivateAbove | undefined;
} {
  return {
    privateExclude: config.permissions?.privateExclude,
    privateAbove: config.permissions?.privateAbove,
  };
}

/**
 * The prompt with the run's context, or a finished result when the context
 * cannot be built. A missing file or a bad range is a usage problem found
 * before any request, so it ends the run as `unusable` (exit 2) and nothing is sent.
 */
export async function contextualized(
  config: AgentConfig,
  prompt: string,
  options: AgentRunCallOptions,
): Promise<string | AgentResult> {
  if (config.context === undefined) return prompt;
  try {
    const built = await promptWithContext(
      {
        workspaceRoot: config.workspaceRoot,
        context: config.context,
        speed: config.speed,
        ...privateOptionsOf(config),
      },
      prompt,
    );
    options.onEvent?.({
      type: 'context.collected',
      mode: built.resolved,
      included: built.receipt?.included.length ?? 0,
      excluded: built.receipt?.excluded.length ?? 0,
      truncated: built.receipt?.truncated ?? false,
    });
    return built.prompt;
  } catch (error: unknown) {
    const result: AgentResult = {
      outcome: 'unusable',
      exitCode: headlessExitCode('unusable'),
      toolCalls: 0,
      deniedCalls: 0,
      text: '',
      error: redactText(error instanceof Error ? error.message : 'The context could not be built.'),
    };
    options.onEvent?.({ type: 'run.finished', result });
    return result;
  }
}
