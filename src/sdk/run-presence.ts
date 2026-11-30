import { PresenceHeartbeat, presenceBeatForError } from '../core/presence-heartbeat';
import { PRESENCE_MIN_DELAY_MS } from '../core/presence-heartbeat.constants';

import type { PresenceBeat } from '../core/presence-heartbeat.types';
import type { RunPresence, SharedPresence } from './run-presence.types';

/** One heartbeat per sign-in, however many runs (continuations, parallel tasks) hold it. */
const open = new WeakMap<object, SharedPresence>();

async function beat(entry: SharedPresence, signal: AbortSignal): Promise<PresenceBeat> {
  if (entry.send === undefined) return { kind: 'held', retryInMs: PRESENCE_MIN_DELAY_MS };
  try {
    await entry.send(signal);
    return { kind: 'sent' };
  } catch (error: unknown) {
    // Never reported: presence must not fail, slow or add output to a run.
    return presenceBeatForError(error);
  }
}

function create(): SharedPresence {
  const entry: SharedPresence = {
    holders: 0,
    send: undefined,
    heartbeat: new PresenceHeartbeat((signal) => beat(entry, signal)),
  };
  return entry;
}

/** The presence a run holds, only when its configuration says a person is here. */
export function runPresenceFor(config: {
  readonly reportPresence?: boolean | undefined;
  readonly auth: object;
}): RunPresence | undefined {
  return config.reportPresence === true ? openRunPresence(config.auth) : undefined;
}

/**
 * Presence for an interactive run of `credential`: it starts with the first
 * sign-in and ends when the last run holding it closes.
 */
function openRunPresence(credential: object): RunPresence {
  const entry = open.get(credential) ?? create();
  open.set(credential, entry);
  entry.holders += 1;
  let closed = false;
  return {
    signedIn: (send) => {
      entry.send = send;
      entry.heartbeat.start();
    },
    close: () => {
      if (closed) return;
      closed = true;
      entry.holders -= 1;
      if (entry.holders > 0) return;
      entry.heartbeat.stop();
      open.delete(credential);
    },
  };
}
