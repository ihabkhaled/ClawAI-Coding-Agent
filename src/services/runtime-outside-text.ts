import { webText } from '../core/web-text';
import { carriesOutsideText } from '../sdk/outside-text';

import { RuntimeToolRouter } from './runtime-tool-router';

import type { RuntimePolicyV2Adapter } from './runtime-policy-v2-adapter';
import type { RuntimeStudioRuns } from './runtime-studio-runs';
import type { RuntimeToolRegistration } from './runtime-tool-router';

export type { RuntimeToolRouter };

type Runs = Pick<RuntimeStudioRuns, 'inputOf' | 'ownerOf'>;

/** The run, the conversation's run behind a helper agent's, and the conversation itself. */
function mark(runs: Runs, runId: string): void {
  const owner = runs.ownerOf(runId);
  webText.mark(runId, owner, runs.inputOf(owner)?.threadId);
}

/**
 * Every tool, watched for text from outside: pages, servers, connected apps and
 * pull request threads mark the conversation, like the agent's own web search.
 */
export function markingOutsideText(
  registrations: readonly RuntimeToolRegistration[],
  runs: Runs,
): RuntimeToolRegistration[] {
  return registrations.map((registration) => ({
    ...registration,
    executor: {
      execute: async (invocation, signal) => {
        // Before as well as after: a failure can quote the page it failed on.
        if (carriesOutsideText(invocation)) mark(runs, invocation.runId);
        const output = await registration.executor.execute(invocation, signal);
        if (carriesOutsideText(invocation, output.structured)) mark(runs, invocation.runId);
        return output;
      },
    },
  }));
}

/** The studio's router over the watched tools. */
export function watchedRouter(
  registrations: readonly RuntimeToolRegistration[],
  runs: Runs,
  policy: RuntimePolicyV2Adapter,
): RuntimeToolRouter {
  return new RuntimeToolRouter(markingOutsideText(registrations, runs), policy);
}
