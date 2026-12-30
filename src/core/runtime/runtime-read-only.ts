import { RESEARCH_MODE_WEB_OPERATIONS } from '../research-mode';
import { WEB_TEXT_TOOL_NAME } from '../web-text.constants';

import { classifiedOperation } from './runtime-operation-classification';
import { READ_ONLY_RUN_TOOLS } from './runtime-read-only.constants';

import type { ResearchMode } from '../research-mode';
import type { ToolDefinition } from './runtime-tool-contracts';

/** Whether a read-only run may make this call: a listed tool, and an operation classed as a local read. */
export function isReadOnlyCall(toolName: string, operation: string): boolean {
  if (!READ_ONLY_RUN_TOOLS.has(toolName)) return false;
  const classification = classifiedOperation(toolName, operation);
  return classification?.effect === 'read' && classification.risk === 'R0';
}

/**
 * The catalog of a read-only run. A write is not in it, so the backend cannot
 * admit one, and a run resumed after a reload keeps the same narrow catalog
 * because the journal stores the definitions the run started with.
 */
export function readOnlyToolDefinitions(
  definitions: readonly ToolDefinition[],
): readonly ToolDefinition[] {
  return definitions.flatMap((definition) => {
    const operations = definition.operations.filter((operation) =>
      isReadOnlyCall(definition.name, operation),
    );
    return operations.length === 0 ? [] : [{ ...definition, operations }];
  });
}

/**
 * The catalog one run is offered: nothing where the workspace offers no read tool,
 * the local reads of a read-only run, and everything otherwise.
 */
export function runDefinitions(
  offered: readonly ToolDefinition[],
  run: {
    readonly readOnly?: boolean | undefined;
    readonly noTools?: boolean | undefined;
    readonly webMode?: ResearchMode | undefined;
  },
): readonly ToolDefinition[] {
  if (run.noTools === true) return [];
  if (run.readOnly === true) return readOnlyToolDefinitions(offered);
  return run.webMode === undefined ? offered : withWebMode(offered, run.webMode);
}

/** The web tool as far as the person's Web research choice allows; Off removes it. */
function withWebMode(
  definitions: readonly ToolDefinition[],
  mode: ResearchMode,
): readonly ToolDefinition[] {
  return definitions.flatMap((definition) => {
    if (definition.name !== WEB_TEXT_TOOL_NAME) return [definition];
    const allowed = RESEARCH_MODE_WEB_OPERATIONS[mode];
    const operations = definition.operations.filter((operation) => allowed.includes(operation));
    return operations.length === 0 ? [] : [{ ...definition, operations }];
  });
}
