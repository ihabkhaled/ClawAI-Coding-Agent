import { MCP_OAUTH_MAX_SCOPE_CHARACTERS, MCP_OAUTH_MAX_SCOPES } from './mcp-oauth.constants';

/** RFC 6749 section 3.3: printable ASCII without space, quote and backslash. */
const SCOPE_TOKEN = /^[!#-[\]-~]+$/u;

/** One list without repeats, in the order given. Malformed scopes are dropped. */
export function unionScopes(...lists: readonly (readonly string[])[]): readonly string[] {
  const valid = lists
    .flat()
    .filter((scope) => scope.length <= MCP_OAUTH_MAX_SCOPE_CHARACTERS && SCOPE_TOKEN.test(scope));
  return [...new Set(valid)].slice(0, MCP_OAUTH_MAX_SCOPES);
}

export function splitScopes(value: string | undefined): readonly string[] {
  return unionScopes((value ?? '').split(' '));
}

/** The scopes a challenge asks for that the last sign-in did not request. */
export function missingScopes(
  requested: readonly string[],
  required: readonly string[],
): readonly string[] {
  return required.filter((scope) => !requested.includes(scope));
}
