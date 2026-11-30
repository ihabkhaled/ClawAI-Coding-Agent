import type { PresenceHeartbeat } from '../core/presence-heartbeat';

export type PresenceSend = (signal: AbortSignal) => Promise<void>;

/** What one run holds; `close` it when the run is over. */
export interface RunPresence {
  readonly signedIn: (send: PresenceSend) => void;
  readonly close: () => void;
}

export interface SharedPresence {
  holders: number;
  send: PresenceSend | undefined;
  readonly heartbeat: PresenceHeartbeat;
}
