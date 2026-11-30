import type { ConnectionPin } from '../../sdk/pinned-connection.types';

/** Where an endpoint leads: `mixed` is a name with public and private answers. */
export type McpEndpointReach = 'public' | 'inside' | 'mixed' | 'unknown' | 'metadata';

/** What was judged: where the URL leads, and the only addresses a request to it may use. */
export interface McpEndpointApproval {
  readonly reach: McpEndpointReach;
  readonly pin: ConnectionPin;
}
