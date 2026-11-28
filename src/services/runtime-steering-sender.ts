import type { RuntimeRunService } from './runtime-run-service';
import type { SteeringCursor } from './runtime-steering-sender.types';

/** Held per run object, so it goes away with the run. */
const cursors = new WeakMap<RuntimeRunService, SteeringCursor>();

/**
 * Sends one steering message with the number the backend expects next.
 *
 * The backend refuses any number but the next one. The run service's ledger
 * never receives backend events, so its count stays where it started and a
 * second message in one run was refused. Sends are therefore queued, and the
 * count moves only after the backend accepted a message.
 */
export async function sendInSteeringOrder(
  runtime: RuntimeRunService,
  observedNext: number,
  send: (sequence: number) => Promise<unknown>,
): Promise<void> {
  const cursor = cursors.get(runtime) ?? { next: 0, tail: Promise.resolve() };
  cursors.set(runtime, cursor);
  const turn = cursor.tail.then(async () => {
    const sequence = Math.max(cursor.next, observedNext);
    await send(sequence);
    cursor.next = sequence + 1;
  });
  // A refused message must not block the ones after it.
  cursor.tail = turn.catch(() => undefined);
  await turn;
}
