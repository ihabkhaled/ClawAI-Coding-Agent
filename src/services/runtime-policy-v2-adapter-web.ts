import { webText } from '../core/web-text';
import { WEB_TEXT_TOOL_NAME } from '../core/web-text.constants';

import type { PolicyRequest } from '../core/policy-v2';
import type { ToolInvocation } from '../core/runtime/runtime-tool-contracts';
import type { RuntimeToolPolicyDecision } from './runtime-tool-dispatcher';

/** The run that asks and the conversation it belongs to. */
export interface WebTextScope {
  readonly owner: string;
  readonly thread: string | undefined;
}

/** True when this call changes something after the run or its conversation read the web. */
export function followsWebText(request: PolicyRequest, scope: WebTextScope): boolean {
  if (request.effect === 'read' || request.mode === 'BYPASS_PERMISSIONS') return false;
  return webText.holds(scope.owner, scope.thread);
}

/** An allowed web call leaves its text in the run and in the conversation. */
export function noteWebText(
  invocation: ToolInvocation,
  scope: WebTextScope,
  answer: RuntimeToolPolicyDecision,
): RuntimeToolPolicyDecision {
  if (answer.decision === 'allow' && invocation.toolName === WEB_TEXT_TOOL_NAME) {
    webText.mark(scope.owner, scope.thread);
  }
  return answer;
}

/** Only the card says why: rules and the capability keep the request as it was judged. */
export function webTextCard(request: PolicyRequest, fromWeb: boolean): PolicyRequest {
  return fromWeb && request.subject !== undefined
    ? { ...request, subject: { ...request.subject, webText: true } }
    : request;
}
