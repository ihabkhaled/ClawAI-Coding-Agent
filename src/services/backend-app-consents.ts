import { decideAgentConsent } from '../backend/clawai-connections-client';
import { AGENT_CONSENT_PATH } from '../backend/clawai-connections-client.constants';
import { agentPendingConsentsSchema } from '../backend/clawai-connections-client.schema';

import type { BackendClient } from '../backend/backend-client';
import type { AppApprovalPorts } from './runtime-app-approvals.types';

/** The server's consent routes, the same ones the web chat reads and answers on. */
export function backendAppConsents(
  backend: () => BackendClient,
): Pick<AppApprovalPorts, 'decide' | 'pending'> {
  return {
    decide: (requestId, choice, confirmDestructive) =>
      decideAgentConsent(
        (path, schema, options) => backend().integrationRequest(path, schema, options),
        requestId,
        choice,
        confirmDestructive,
      ),
    pending: async (threadId) => {
      const query = new URLSearchParams({ conversationId: threadId });
      const rows = await backend().integrationRequest(
        `${AGENT_CONSENT_PATH}?${query.toString()}`,
        agentPendingConsentsSchema,
      );
      return rows.map(({ id, pluginName, ...row }) => ({
        ...row,
        requestId: id,
        appName: pluginName,
      }));
    },
  };
}
