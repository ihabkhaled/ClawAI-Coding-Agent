import { headlessExitCode } from '../core/headless-outcome';
import { redactText } from '../core/redaction';

import { promptWithContext } from './agent-context';

import type { AgentConfig, AgentResult, AgentRunCallOptions } from './create-agent.types';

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
      { workspaceRoot: config.workspaceRoot, context: config.context, speed: config.speed },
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
