import type { HeadlessInvocation } from './headless-args.types';
import type { HeadlessSessionStore } from './headless-session-store.types';

/** The thread to continue, undefined for a fresh one, or null when `--continue` has nothing. */
export async function threadToResume(
  invocation: HeadlessInvocation,
  sessions: HeadlessSessionStore,
  scope: { readonly backendUrl: string; readonly workspace: string },
): Promise<string | undefined | null> {
  if (invocation.continueLast !== true) return invocation.resume;
  return (await sessions.latest(scope)) ?? null;
}
