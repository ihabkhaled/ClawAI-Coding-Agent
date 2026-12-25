import { version } from '../../package.json';

import {
  CLIENT_VERSION_HEADER,
  REDIRECT_ERROR_NAME,
  REDIRECT_MESSAGE,
} from './client-version.constants';

let redirectMessage = REDIRECT_MESSAGE;

/** The editor passes the words in its own language; other hosts keep English. */
export function localizeRedirectMessage(text: string): void {
  redirectMessage = text;
}

/** `fetch` says only "fetch failed" for a redirect; this says what to change. */
function namedRedirect(error: unknown): unknown {
  const cause: unknown = error instanceof Error ? error.cause : undefined;
  if (!(cause instanceof Error) || !cause.message.includes('redirect')) return error;
  const refused = new Error(redirectMessage, { cause: error });
  refused.name = REDIRECT_ERROR_NAME;
  return refused;
}

/**
 * `fetch` for requests to ClawAI, and to nothing else: it names this client's
 * version. A redirect is an error, because following one would carry the header
 * to a host nobody chose.
 *
 * Without a `fetcher` the global is read at call time.
 */
export function clawFetch(fetcher?: typeof fetch): typeof fetch {
  return async (input, init) => {
    try {
      return await (fetcher ?? fetch)(input, {
        ...init,
        headers: {
          ...(init?.headers as Record<string, string> | undefined),
          [CLIENT_VERSION_HEADER]: version,
        },
        redirect: 'error',
      });
    } catch (error: unknown) {
      throw namedRedirect(error);
    }
  };
}
