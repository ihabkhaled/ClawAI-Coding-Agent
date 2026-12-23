import { KEEP_AWAKE_MAX_MS, KEEP_AWAKE_START_DELAY_MS } from '../core/keep-awake.constants';

import type { KeepAwakeHandle } from '../infrastructure/keep-awake-helper.types';
import type { KeepAwakePorts, KeepAwakeState } from './keep-awake-service.types';

/**
 * Work in progress that is not waiting for the user. The panel shows one card
 * at a time and does not say whose it is, so a card accounts for one request.
 */
function isWorking(state: KeepAwakeState): boolean {
  const waiting = state.approvalRequest !== undefined || state.questionRequest !== undefined;
  return state.generationQueue.active.length > (waiting ? 1 : 0);
}

/** Holds one helper process while the agent works, and lets go at every other moment. */
export class KeepAwakeService {
  private handle: KeepAwakeHandle | undefined;
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** Set at the first hold and kept until nothing runs, so a pause does not buy more time. */
  private deadline: number | undefined;
  private unavailable = false;

  constructor(private readonly ports: KeepAwakePorts) {}

  update(state: KeepAwakeState): void {
    if (state.generationQueue.active.length === 0) this.deadline = undefined;
    if (isWorking(state) && !this.unavailable && this.ports.enabled()) this.want();
    else this.release();
  }

  /** The setting changed: a helper that failed before gets another chance. */
  retry(): void {
    this.unavailable = false;
  }

  dispose(): void {
    this.release();
  }

  private want(): void {
    if (this.timer !== undefined) return;
    if (this.deadline !== undefined && Date.now() >= this.deadline) return;
    this.timer = setTimeout(() => {
      this.hold();
    }, KEEP_AWAKE_START_DELAY_MS);
  }

  private hold(): void {
    this.deadline ??= Date.now() + KEEP_AWAKE_MAX_MS;
    this.timer = setTimeout(
      () => {
        this.release();
      },
      Math.max(0, this.deadline - Date.now()),
    );
    try {
      this.handle = this.ports.start(() => {
        this.failed('the helper stopped');
      });
    } catch (error: unknown) {
      this.failed(String(error));
    }
  }

  /** Said once in the log, and not tried again until the setting changes. */
  private failed(reason: string): void {
    this.handle = undefined;
    this.unavailable = true;
    this.release();
    this.ports.log(`The computer cannot be kept awake during runs: ${reason}`);
  }

  private release(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.handle?.release();
    this.handle = undefined;
  }
}
