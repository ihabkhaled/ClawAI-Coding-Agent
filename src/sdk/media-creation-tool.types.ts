import type { MediaCreationPort } from '../backend/media-creation-client.types';
import type { AgentPermissions } from './workspace-toolkit.types';

/** Turns `workspace.create-media` on; its presence in `AgentConfig.createMedia` is the opt-in. */
export interface AgentMediaOptions {
  /** Substituted in tests. */
  readonly port?: MediaCreationPort | undefined;
}

export interface MediaToolkitOptions {
  readonly workspace: string;
  readonly permissions: AgentPermissions;
  readonly port: MediaCreationPort;
}
