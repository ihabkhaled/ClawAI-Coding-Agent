import { HEADLESS_CLIENT_NAME } from './headless-session.constants';

/**
 * How the bootstrap sign-in names itself, tried in order. A server that knows
 * `CLI` takes the first; today's accepts `WEB` and `VSCODE` only, so the second;
 * one older than the field rejects any label, so the last sends none. `WEB` is
 * never sent: a CLI is not the web app.
 */
export const HEADLESS_LOGIN_LABELS: readonly Readonly<Record<string, string>>[] = [
  { clientKind: 'CLI', clientName: HEADLESS_CLIENT_NAME },
  { clientKind: 'VSCODE', clientName: HEADLESS_CLIENT_NAME },
  {},
];

export const LOGIN_PATH = '/auth/login';
export const LOGOUT_PATH = '/auth/logout';

/** Ending the bootstrap session is tried once and never holds a run up for long. */
export const BOOTSTRAP_LOGOUT_TIMEOUT_MS = 10_000;
