import { resultWithScopedRules } from '../sdk/scoped-rules-run';

import { isRuntimeToolExecutionOutputValid } from './runtime-tool-dispatcher';

import type {
  ScopedRulesRuntime,
  ScopedRulesSource,
  ScopedRulesStart,
} from './scoped-rules-context.types';

let active: ScopedRulesSource | undefined;

/**
 * Makes the scoped-rules feature reachable from the paths that start a run.
 *
 * Process-wide for the reason given in `project-memory-context.ts`: those paths
 * are built before any feature is registered, and with no source they behave as
 * if there were no such rules.
 */
export function useScopedRulesSource(source: ScopedRulesSource): { dispose(): void } {
  // One owner: a second feature taking the slot would silently cut the first one off.
  if (active !== undefined && active !== source) {
    throw new Error('Two features claim the scoped-rules source.');
  }
  active = source;
  return {
    dispose: () => {
      if (active === source) active = undefined;
    },
  };
}

/** The rules for one request in `root` and the files that are open. */
export function scopedRulesFor(root: string, request: string): string {
  const start = active?.start(root);
  return start === undefined ? '' : start.rules.forPrompt(request, start.openFiles);
}

/** Scoped rules for a starting run: some with the prompt, the rest as files come into play. */
export function scopedRulesRuntime(
  prompt: string,
  root: () => string | undefined,
): ScopedRulesRuntime {
  let current: ScopedRulesStart | undefined;
  return {
    preamble: () => {
      const folder = root();
      current = folder === undefined ? undefined : active?.start(folder);
      return current === undefined ? '' : current.rules.forPrompt(prompt, current.openFiles);
    },
    executor: (inner) => ({
      execute: async (invocation, signal) => {
        const output = await inner.execute(invocation, signal);
        const { structured } = output;
        if (current === undefined || structured === undefined) return output;
        const annotated = {
          ...output,
          structured: resultWithScopedRules(current.rules, invocation, structured),
        };
        // A result that is already as large as allowed is worth more than the rules.
        return isRuntimeToolExecutionOutputValid(annotated) ? annotated : output;
      },
    }),
  };
}
