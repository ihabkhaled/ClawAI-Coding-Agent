/** The header ClawAI reads the client's version from (`CLIENT_VERSION_HEADER` in chat-service). */
export const CLIENT_VERSION_HEADER = 'x-claw-client-version';

export const REDIRECT_ERROR_NAME = 'ClawRedirectError';

export const REDIRECT_MESSAGE =
  'The ClawAI server address redirects to another address, which is not followed. Set the address it redirects to (for example the https one).';
