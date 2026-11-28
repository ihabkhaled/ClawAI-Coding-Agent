/** What this window has sent to one run. */
export interface SteeringCursor {
  /** The number after the last message the backend accepted. */
  next: number;
  /** Settles when the message in flight has been answered. */
  tail: Promise<unknown>;
}
