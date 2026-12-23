export type ChatInterruptAction = 'stop-run' | 'warn' | 'exit';

/**
 * What Ctrl+C means in the chat. While a run is going the first press stops it
 * and the second leaves at once. At the prompt the first press only warns, so a
 * slip of the finger does not end the session, and the second leaves.
 */
export class ChatInterrupts {
  private stopping = false;
  private armed = false;

  press(running: boolean): ChatInterruptAction {
    if (running) {
      if (this.stopping) return 'exit';
      this.stopping = true;
      return 'stop-run';
    }
    if (this.armed) return 'exit';
    this.armed = true;
    return 'warn';
  }

  /** A run ended: the next run starts with a fresh first press. */
  runEnded(): void {
    this.stopping = false;
  }

  /** Something was typed: a warning no longer counts. */
  typed(): void {
    this.armed = false;
  }
}
