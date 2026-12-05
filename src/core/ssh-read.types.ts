import type { SSH_REMOTE_COMMANDS } from './ssh-read.constants';

export type SshRemoteOperation = keyof typeof SSH_REMOTE_COMMANDS;

export interface SshHost {
  readonly name: string;
  readonly hostname: string;
  readonly port: number;
  readonly user: string;
  readonly identityFile: string;
  /** `type base64` public keys of the server. Any other key is refused. */
  readonly hostKeys: readonly string[];
  /** The only units `service-status` and `service-logs` may name. */
  readonly services: readonly string[];
}

export interface SshInventory {
  readonly enabled: boolean;
  readonly hosts: readonly SshHost[];
}

export interface SshReadRequest {
  readonly host: SshHost;
  readonly operation: SshRemoteOperation;
  readonly command: string;
}
