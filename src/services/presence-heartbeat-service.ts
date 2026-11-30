import { PresenceHeartbeat, presenceBeatForError } from '../core/presence-heartbeat';

import type { ExtensionSnapshot, ExtensionState } from '../core/extension-state';
import type { PresenceBeat } from '../core/presence-heartbeat.types';
import type { PresenceHeartbeatPorts } from './presence-heartbeat-service.types';

function accountOf(snapshot: ExtensionSnapshot): string | undefined {
  return snapshot.connected && snapshot.user !== undefined
    ? `${snapshot.backendUrl}|${snapshot.user.id}`
    : undefined;
}

/**
 * Keeps the signed-in person shown online while the editor runs, focused or
 * not. It follows the connection state: a heartbeat starts at sign-in (and at
 * activation with a stored session), and ends at sign-out, a lost session, a
 * change of server or account, and deactivate. One window beats for all of
 * them, nothing is ever shown for a failure, and only the first failure of a
 * streak is logged, without its detail.
 */
export class PresenceHeartbeatService {
  private heartbeat: PresenceHeartbeat | undefined;
  private account: string | undefined;
  private failing = false;
  private readonly unsubscribe: () => void;

  constructor(
    state: ExtensionState,
    private readonly ports: PresenceHeartbeatPorts,
  ) {
    this.unsubscribe = state.subscribe((snapshot) => {
      this.follow(accountOf(snapshot));
    });
  }

  dispose(): void {
    this.unsubscribe();
    this.follow(undefined);
  }

  private follow(account: string | undefined): void {
    if (account === this.account) return;
    this.heartbeat?.stop();
    this.heartbeat = undefined;
    if (this.account !== undefined) this.ports.lease.release();
    this.account = account;
    this.failing = false;
    if (account === undefined) return;
    this.heartbeat = new PresenceHeartbeat((signal) => this.beat(account, signal));
    this.heartbeat.start();
  }

  private async beat(account: string, signal: AbortSignal): Promise<PresenceBeat> {
    const claim = this.ports.lease.claim(account);
    if (!claim.claimed) return { kind: 'held', retryInMs: claim.retryInMs };
    try {
      await this.ports.send(signal);
      this.failing = false;
      return { kind: 'sent' };
    } catch (error: unknown) {
      const outcome = presenceBeatForError(error);
      if (outcome.kind === 'failed' && !this.failing) {
        this.failing = true;
        this.ports.log('ClawAI presence could not be reported; retrying less often.');
      }
      if (outcome.kind === 'ended') this.ports.lease.release();
      return outcome;
    }
  }
}
