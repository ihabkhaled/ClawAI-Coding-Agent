import { redactPrivateKeys, redactWebTokens } from './redaction-linear';
import { globalSecretKeyFormats } from './secret-key-formats.constants';

const sensitiveKeyPattern =
  /(?:access.?token|refresh.?token|authorization|cookie|password|passphrase|secret|api.?key|client.?secret|credential|token)/iu;
const bearerPattern = /(\bBearer\s+)[A-Za-z0-9._~+/=-]+/giu;
/**
 * The editor's proxy support names the proxies it could not reach as
 * `PROXY user:password@host`, with no `://` for the URL rule below to find
 * (VS Code 1.106.0; newer builds clean it themselves). The rest of the line goes.
 */
const proxyListPattern = /(socket connection to proxies: )[^\r\n]+/gu;
/** `Authorization: Basic …` carries a reusable password in base64. */
const authorizationSchemePattern =
  /(\bAuthorization\s*[:=]\s*(?:Basic|Digest|Token)\s+)[^\s"',}]+/giu;
/** `scheme://user:password@host` and `https://TOKEN@host` put the secret in the URL. */
// Anchored on `://`, not on the scheme before it: searching for a scheme is quadratic.
const urlUserinfoPattern = /(:\/\/)[^\s/@]+@/gu;
const sensitiveQueryPattern =
  /([?&#](?:access_token|refresh_token|id_token|token|api_key|apikey|key|secret|password|code|authorization_code)=)[^&\s]+/giu;
/** A JSON `"code"` member: an OAuth code is single-use but valid until spent. */
const jsonOauthPattern = /("(?:code|authorization_code|id_token)"\s*:\s*")[^"]+/giu;
/** The whole header: `Cookie: a=1; sid=…` carries several secrets, not one. */
const cookieHeaderPattern = /(\b(?:Set-)?Cookie\s*:\s*)[^\r\n"]+/giu;
/**
 * Vendor key formats are a secret wherever they appear, named or not. One list,
 * shared with the staged-diff scan (`secret-key-formats.constants.ts`).
 */
export const vendorKeyPattern = new RegExp(
  globalSecretKeyFormats()
    .map((pattern) => `(?:${pattern.source})`)
    .join('|'),
  'gu',
);

/**
 * A word boundary does not sit between an underscore and a letter, so it
 * misses the shape secrets most often take in a shell: `GITHUB_TOKEN=…`,
 * `AWS_SECRET_ACCESS_KEY=…`. An underscore is accepted as a boundary for
 * that reason, and an underscore-joined tail is allowed after the keyword so
 * `AWS_SECRET_ACCESS_KEY=` matches. The tail must start with an underscore:
 * `SECRETARY_NAME=Alice` is a name, not a secret, and redacting it would make
 * a log useless to protect nothing. Every screenful of `env` was passing
 * through unredacted before this.
 *
 * The tail is bounded, far past any real name: unbounded, a long name with no
 * value made the search quadratic.
 */
const sensitiveAssignmentPattern =
  /((?:\b|_)(?:access.?token|refresh.?token|cookie|password|passphrase|secret|api.?key|client.?secret|credential|token)(?:_[A-Za-z0-9_]{0,256})?["']?\s*[:=]\s*["']?)[^"',&\s}]+/giu;

/** Database clients read these; the keyword rule misses them (`PG` is glued on). */
const databasePasswordPattern =
  /(\b(?:PGPASSWORD|MYSQL_PWD)\s*=\s*)(?:"[^"\r\n]*"|'[^'\r\n]*'|[^\s"']+)/giu;
/** A quoted value is secret to its closing quote, spaces included. */
const quotedAssignmentPattern =
  /((?:\b|_)(?:access.?token|refresh.?token|password|passphrase|client.?secret|secret|api.?key|credential|token)(?:_[A-Za-z0-9_]{0,256})?["']?\s*[:=]\s*)(["'])[^"'\r\n]*\2/giu;

function redactRecord(
  value: Record<string, unknown>,
  seen: WeakSet<object>,
): Record<string, unknown> {
  if (seen.has(value)) {
    return { circular: '[REDACTED]' };
  }
  seen.add(value);

  return Object.fromEntries(
    Object.entries(value).map(([key, entry]) => [
      key,
      sensitiveKeyPattern.test(key) ? '[REDACTED]' : redactUnknown(entry, seen),
    ]),
  );
}

function redactUnknown(value: unknown, seen: WeakSet<object>): unknown {
  if (typeof value === 'string') {
    return redactText(value);
  }
  if (Array.isArray(value)) {
    if (seen.has(value)) {
      return ['[REDACTED]'];
    }
    seen.add(value);
    return value.map((entry) => redactUnknown(entry, seen));
  }
  if (value !== null && typeof value === 'object') {
    return redactRecord(value as Record<string, unknown>, seen);
  }
  return value;
}

export function redactValue(value: unknown): unknown {
  return redactUnknown(value, new WeakSet());
}

export function redactText(value: string): string {
  return redactWebTokens(redactPrivateKeys(value))
    .replace(proxyListPattern, '$1[REDACTED]')
    .replace(vendorKeyPattern, '[REDACTED]')
    .replace(cookieHeaderPattern, '$1[REDACTED]')
    .replace(jsonOauthPattern, '$1[REDACTED]')
    .replace(bearerPattern, '$1[REDACTED]')
    .replace(authorizationSchemePattern, '$1[REDACTED]')
    .replace(urlUserinfoPattern, '$1[REDACTED]@')
    .replace(sensitiveQueryPattern, '$1[REDACTED]')
    .replace(databasePasswordPattern, '$1[REDACTED]')
    .replace(quotedAssignmentPattern, '$1$2[REDACTED]$2')
    .replace(sensitiveAssignmentPattern, '$1[REDACTED]');
}

/**
 * A value as one line of redacted JSON that still parses. A key block with no end
 * is hidden to the end of its own string; in the finished line that would be the
 * end of the JSON.
 */
export function redactJson(value: unknown): string {
  return redactText(
    JSON.stringify(value, (_key, entry: unknown) =>
      typeof entry === 'string' ? redactPrivateKeys(entry) : entry,
    ),
  );
}
