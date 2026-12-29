import type { ReplayTarget } from './request-replay.types';

/**
 * A run nobody asked for from a panel (startup recovery) may report before any
 * panel exists. Its messages are kept and given to the sidebar once its script
 * is ready. Only the newest such run is kept.
 */
export class RequestReplay {
  private requestId: string | undefined;
  private log: unknown[] = [];
  private live: ReplayTarget | undefined;

  keep(requestId: string): void {
    this.requestId = requestId;
    this.log = [];
  }

  owns(requestId: string): boolean {
    return requestId === this.requestId;
  }

  async post(message: unknown): Promise<void> {
    this.log.push(message);
    await this.live?.postMessage(message);
  }

  /** The array iterator also reaches messages recorded while this is posting. */
  async attach(target: ReplayTarget): Promise<void> {
    this.live = undefined;
    for (const message of this.log) await target.postMessage(message);
    this.live = target;
  }

  detach(): void {
    this.live = undefined;
  }

  clear(): void {
    this.requestId = undefined;
    this.log = [];
  }
}
