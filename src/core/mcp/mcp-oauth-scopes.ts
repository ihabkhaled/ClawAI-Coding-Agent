import { MCP_OAUTH_MAX_SCOPE_CHARACTERS, MCP_OAUTH_MAX_SCOPES } from './mcp-oauth.constants';

/** RFC 6749 section 3.3 scope-token character: 0x21, 0x23-0x5B and 0x5D-0x7E. */
function isScopeCharacter(code: number): boolean {
  return code === 0x21 || (code >= 0x23 && code <= 0x5b) || (code >= 0x5d && code <= 0x7e);
}

/** A scope is one or more scope characters: printable ASCII without space, quote and backslash. */
function isScopeToken(scope: string): boolean {
  if (scope.length === 0) {
    return false;
  }
  for (let index = 0; index < scope.length; index += 1) {
    if (!isScopeCharacter(scope.charCodeAt(index))) {
      return false;
    }
  }
  return true;
}

/** One list without repeats, in the order given. Malformed scopes are dropped. */
export function unionScopes(...lists: readonly (readonly string[])[]): readonly string[] {
  const valid = lists
    .flat()
    .filter((scope) => scope.length <= MCP_OAUTH_MAX_SCOPE_CHARACTERS && isScopeToken(scope));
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
