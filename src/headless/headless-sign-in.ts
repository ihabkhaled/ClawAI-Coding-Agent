import { createHash, randomUUID } from 'node:crypto';

import { HEADLESS_CALLBACK_URI, HEADLESS_CLIENT_NAME } from './headless-session.constants';
import { HEADLESS_LOGIN_LABELS, LOGIN_PATH } from './headless-sign-in.constants';
import { RuntimeHttpError } from './runtime-http-error';

import type { HeadlessSignInPorts } from './headless-sign-in.types';
import type { HeadlessCredentials } from './headless-transport.types';
import type { SessionTokens } from './token-session.types';

/** A login refused only because the server does not accept this client label. */
function rejectsTheLabel(error: unknown): boolean {
  return (
    error instanceof RuntimeHttpError &&
    error.status === 400 &&
    (error.code === 'VALIDATION_FAILED' || error.detail.includes('clientKind'))
  );
}

async function bootstrapLogin(
  ports: HeadlessSignInPorts,
  credentials: HeadlessCredentials,
): Promise<string> {
  const body = { email: credentials.email, password: credentials.password };
  for (const [index, label] of HEADLESS_LOGIN_LABELS.entries()) {
    try {
      const login = await ports.post<{ tokens: { accessToken: string } }>(LOGIN_PATH, {
        ...body,
        ...label,
      });
      return login.tokens.accessToken;
    } catch (error: unknown) {
      if (index === HEADLESS_LOGIN_LABELS.length - 1 || !rejectsTheLabel(error)) throw error;
    }
  }
  throw new Error('The sign-in has no client label to try');
}

function randomToken(): string {
  return Buffer.from(`${randomUUID()}${randomUUID()}`).subarray(0, 32).toString('base64url');
}

/** Approves an authorization with the bootstrap session and exchanges the code for tokens. */
async function exchangeWith(ports: HeadlessSignInPorts, bootstrap: string): Promise<SessionTokens> {
  const verifier = randomToken();
  const init = await ports.post<{ requestId: string }>('/auth/vscode/authorize/init', {
    callbackUri: HEADLESS_CALLBACK_URI,
    state: randomToken(),
    codeChallenge: createHash('sha256').update(verifier).digest('base64url'),
    clientName: HEADLESS_CLIENT_NAME,
  });
  const approval = await ports.post<{ redirectUri: string }>(
    '/auth/vscode/authorize/approve',
    { requestId: init.requestId },
    bootstrap,
  );
  const code = new URL(approval.redirectUri).searchParams.get('code');
  if (code === null) throw new Error('Authorization approval returned no code');
  const exchanged = await ports.post<{ tokens: SessionTokens }>('/auth/vscode/authorize/exchange', {
    code,
    codeVerifier: verifier,
  });
  return exchanged.tokens;
}

/**
 * Completes the VS Code authorization without a browser.
 *
 * The approval step is an ordinary authenticated call. The page a person sees in
 * the product is a client for it, not a gate in front of it, which is the only
 * reason a headless run can authenticate at all. The password sign-in exists only
 * to approve, so its session is ended as soon as the exchange is done (or has
 * failed): the run's own session is the one that stays.
 */
export async function authorizeHeadless(
  ports: HeadlessSignInPorts,
  credentials: HeadlessCredentials,
): Promise<SessionTokens> {
  const bootstrap = await bootstrapLogin(ports, credentials);
  try {
    return await exchangeWith(ports, bootstrap);
  } finally {
    await ports.endSession(bootstrap);
  }
}
