import { isReadOnlyCall } from '../core/runtime/runtime-read-only';

import type { RuntimeToolPolicyDecision, RuntimeToolPolicyPort } from './runtime-tool-dispatcher';

const REFUSED: RuntimeToolPolicyDecision = {
  decision: 'deny',
  code: 'RUN_READ_ONLY',
  message: 'This run may only read the workspace.',
};

/**
 * The policy of a read-only run: everything but a local read is refused before
 * the real policy is asked, so no approval card and no permission mode can
 * widen it. A read still goes through the real policy and its rules.
 */
export function readOnlyToolPolicy(policy: RuntimeToolPolicyPort): RuntimeToolPolicyPort {
  return {
    evaluate: (invocation, signal) =>
      isReadOnlyCall(invocation.toolName, invocation.operation)
        ? policy.evaluate(invocation, signal)
        : Promise.resolve(REFUSED),
  };
}
