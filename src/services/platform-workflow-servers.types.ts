import type { FeatureHost } from './feature-host.types';

/** The parts of the host that say which servers the user has. */
export type WorkflowServersHost = Pick<FeatureHost, 'configuration' | 'state' | 'workspaceScope'>;

export interface WorkflowServers {
  /** Names a run may use now. */
  readonly ready: ReadonlySet<string>;
  /** Names that are configured but that a policy refuses. */
  readonly refused: ReadonlySet<string>;
}
