import type { PresenceClaim } from '../infrastructure/presence-lease-file.types';

export interface PresenceHeartbeatPorts {
  /** Sends one heartbeat with the current session; throws the client's own error. */
  readonly send: (signal: AbortSignal) => Promise<void>;
  readonly lease: {
    claim(account: string): PresenceClaim;
    release(): void;
  };
  /** One line when presence starts failing; never an error shown to the person. */
  readonly log: (message: string) => void;
}
