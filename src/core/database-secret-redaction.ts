const SCHEME_USERINFO = /([a-z][a-z0-9+.-]*:\/\/)[^\s/@]+@/giu;

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function removeAll(text: string, secret: string): string {
  return secret.length === 0 ? text : text.split(secret).join('[REDACTED]');
}

/** The user and password of a connection string, both as typed in the URL and decoded; empty when it is not a URL. */
function credentialsOf(connection: string): { user: string[]; password: string[] } {
  const match = /^[a-z][a-z0-9+.-]*:\/\/([^/?#]*)@/iu.exec(connection);
  const userinfo = match?.[1] ?? '';
  const colon = userinfo.indexOf(':');
  const rawUser = colon < 0 ? userinfo : userinfo.slice(0, colon);
  const rawPassword = colon < 0 ? '' : userinfo.slice(colon + 1);
  const decodedPassword = safeDecode(rawPassword);
  return {
    user: [...new Set([rawUser, safeDecode(rawUser)])],
    password: [
      ...new Set([
        rawPassword,
        decodedPassword,
        encodeURIComponent(decodedPassword),
        encodeURIComponent(rawPassword),
      ]),
    ],
  };
}

/**
 * Removes a database connection's secrets from any text that may reach the model, a log or a card:
 * the whole connection string, its password (as typed, decoded and percent-encoded), the user:password
 * pair and any `scheme://user:pass@` shape. The user name alone is removed only when `includeUser` is
 * set, which errors do; query results do not, because a user name is also ordinary data.
 */
export function redactConnectionSecrets(
  text: string,
  connection: string,
  options: { readonly includeUser?: boolean } = {},
): string {
  const { user, password } = credentialsOf(connection);
  let result = removeAll(text, connection);
  for (const name of user)
    for (const secret of password) result = removeAll(result, `${name}:${secret}`);
  for (const secret of password) result = removeAll(result, secret);
  result = result.replace(SCHEME_USERINFO, '$1[REDACTED]@');
  if (options.includeUser === true)
    for (const name of user) result = name.length >= 2 ? removeAll(result, name) : result;
  return result;
}
