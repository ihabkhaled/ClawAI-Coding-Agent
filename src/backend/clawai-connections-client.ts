import { isBackendSessionBoundaryError } from './backend-errors';
import {
  AGENT_CONSENT_PATH,
  AGENT_INVOKE_PATH,
  AGENT_TOOLS_PATH,
} from './clawai-connections-client.constants';
import {
  agentDecisionSchema,
  agentInvokeSchema,
  agentToolsSchema,
} from './clawai-connections-client.schema';

import type {
  AgentConsentChoice,
  AgentInvokeBody,
  AgentInvokeResponse,
  AgentToolsView,
} from './clawai-connections-client.types';
import type { IntegrationRequester } from './integration-contracts';

/**
 * The tools of the user's own installs and servers, or `undefined` when the feature is not there:
 * an older server (no route), a plan without plugins, an unreadable answer, no network. Only a session
 * that is over is passed on, so the caller can sign in again; every other failure hides the feature.
 */
export async function fetchAgentTools(
  request: IntegrationRequester,
): Promise<AgentToolsView | undefined> {
  try {
    const view = await request(AGENT_TOOLS_PATH, agentToolsSchema);
    return view.planAllowed ? view : undefined;
  } catch (error: unknown) {
    if (isBackendSessionBoundaryError(error)) throw error;
    return undefined;
  }
}

/** Runs one tool on the server. The platform token never leaves it; only the tool's own answer comes back. */
export function invokeAgentTool(
  request: IntegrationRequester,
  body: AgentInvokeBody,
): Promise<AgentInvokeResponse> {
  return request(AGENT_INVOKE_PATH, agentInvokeSchema, { method: 'POST', body });
}

/** Sends the user's answer to a consent question. The server decides once; a second answer loses. */
export async function decideAgentConsent(
  request: IntegrationRequester,
  requestId: string,
  choice: AgentConsentChoice,
  confirmDestructive: boolean,
): Promise<void> {
  await request(
    `${AGENT_CONSENT_PATH}/${encodeURIComponent(requestId)}/decision`,
    agentDecisionSchema,
    { method: 'POST', body: { choice, confirmDestructive } },
  );
}
