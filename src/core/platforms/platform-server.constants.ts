/** `{id}` in an address, an argument or a variable of a catalogue entry. */
export const PLATFORM_PLACEHOLDER_PATTERN = /\{([a-z][A-Za-z0-9_-]*)\}/gu;

export const MAX_PLATFORM_INPUT_LENGTH = 200;

/** The fixed loopback port of the redirect address a user registers with a vendor. */
export const PLATFORM_CALLBACK_PORT = 47_831;

/** One DNS label: a value inside a host name may not add a dot, a port or a path. */
export const PLATFORM_HOST_LABEL_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/iu;

/** A whole DNS name, for a platform the user hosts. No port, no address literal. */
export const PLATFORM_HOST_NAME_PATTERN =
  /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/iu;

/**
 * Characters no argument of a local server may take from the user. There is no
 * shell, but `npx` is a batch file on Windows, and these mean something there.
 */
export const PLATFORM_UNSAFE_ARGUMENT_PATTERN = /[\p{C}\u2028\u2029"'`$%&|<>^;!*?(){}]/u;

/** A fixed address on this computer: `http://127.0.0.1:<port>` or `http://localhost:<port>`, then a path. */
export const PLATFORM_LOOPBACK_URL_PATTERN =
  /^http:\/\/(127\.0\.0\.1|localhost):([0-9]{1,5})((?:[/?#].*)?)$/u;
