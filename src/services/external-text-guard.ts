import { neutralizeExternalToolResult, neutralizeHiddenCharacters } from '../core/external-text';
import { EXTERNAL_TEXT_TOOL_NAMES } from '../core/external-text.constants';

import type { RuntimeToolExecutionOutput } from './runtime-tool-dispatcher';
import type { RuntimeToolRegistration } from './runtime-tool-router';

function neutralizeOutput(
  toolName: string,
  output: RuntimeToolExecutionOutput,
): RuntimeToolExecutionOutput {
  const { structured, modelText } = output;
  return {
    ...output,
    ...(structured === undefined
      ? {}
      : {
          structured: neutralizeExternalToolResult(toolName, structured) as Readonly<
            Record<string, unknown>
          >,
        }),
    ...(modelText === undefined ? {} : { modelText: neutralizeHiddenCharacters(modelText).text }),
  };
}

/**
 * Puts a tool that returns somebody else's text behind the hidden-content
 * filter. Applied where the editor's tools are registered, so a new executor
 * cannot forget it.
 */
export function guardExternalText(registration: RuntimeToolRegistration): RuntimeToolRegistration {
  const { definition, executor } = registration;
  if (!EXTERNAL_TEXT_TOOL_NAMES.has(definition.name)) return registration;
  return {
    definition,
    executor: {
      execute: async (invocation, signal) =>
        neutralizeOutput(definition.name, await executor.execute(invocation, signal)),
    },
  };
}
