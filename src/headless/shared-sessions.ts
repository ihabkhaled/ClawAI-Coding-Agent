import type { TokenSession } from './token-session';

/**
 * One signed-in session per credential object and server, for the whole process.
 *
 * The SDK builds a transport per run, so without this every continuation and
 * every parallel agent of one `auth` signed in again (a new session each time),
 * or adopted the same refresh token twice, which the backend reads as theft.
 * Keyed by the object itself: two callers with equal strings stay separate.
 */
const signIns = new WeakMap<object, Map<string, Promise<TokenSession>>>();
const adopted = new WeakMap<object, Map<string, TokenSession>>();

function perServer<T>(store: WeakMap<object, Map<string, T>>, key: object): Map<string, T> {
  const found = store.get(key);
  if (found !== undefined) return found;
  const created = new Map<string, T>();
  store.set(key, created);
  return created;
}

/**
 * The session this credential already signed in to, or the one `open` makes. A
 * sign-in that failed is forgotten, and one that can no longer renew itself is
 * replaced by a new sign-in.
 */
export async function sharedSignIn(
  credential: object,
  baseUrl: string,
  open: () => Promise<TokenSession>,
): Promise<TokenSession> {
  const sessions = perServer(signIns, credential);
  const held = sessions.get(baseUrl);
  if (held !== undefined) {
    const session = await held;
    if (session.canRefresh()) return session;
    if (sessions.get(baseUrl) !== held) return sharedSignIn(credential, baseUrl, open);
  }
  const opening = open();
  sessions.set(baseUrl, opening);
  opening.catch(() => {
    if (sessions.get(baseUrl) === opening) sessions.delete(baseUrl);
  });
  return opening;
}

/** One rotating session for tokens a caller supplied; its refresh token is used once. */
export function sharedAdoption(
  credential: object,
  baseUrl: string,
  open: () => TokenSession,
): TokenSession {
  const sessions = perServer(adopted, credential);
  const held = sessions.get(baseUrl);
  if (held !== undefined) return held;
  const created = open();
  sessions.set(baseUrl, created);
  return created;
}

/** Signs in afresh next time: the server refused the session this credential held. */
export function forgetSharedSignIn(credential: object): void {
  signIns.delete(credential);
}
