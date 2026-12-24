import { describe, expect, it } from 'vitest';

import { splitScopes, unionScopes } from '../../src/core/mcp/mcp-oauth-scopes';
import { MCP_OAUTH_MAX_SCOPE_CHARACTERS } from '../../src/core/mcp/mcp-oauth.constants';

/** RFC 6749 section 3.3 scope-token characters: 0x21, 0x23-0x5B, 0x5D-0x7E. */
function rfcAllows(code: number): boolean {
  return code === 0x21 || (code >= 0x23 && code <= 0x5b) || (code >= 0x5d && code <= 0x7e);
}

describe('unionScopes character rules', () => {
  it('accepts a one-character scope exactly for the RFC 6749 characters', () => {
    for (let code = 0; code <= 127; code += 1) {
      const scope = String.fromCharCode(code);
      const expected = rfcAllows(code) ? [scope] : [];
      expect(unionScopes([scope]), `character code ${String(code)}`).toEqual(expected);
    }
  });

  it('rejects characters outside ASCII', () => {
    expect(unionScopes(['\u0080', '\u00e9', '\u2603', 'read\u00e9'])).toEqual([]);
  });

  it('rejects the empty scope', () => {
    expect(unionScopes([''])).toEqual([]);
  });

  it('rejects a scope with one bad character among good ones', () => {
    expect(unionScopes(['read write', 'read"', 'read\\', 'read'])).toEqual(['read']);
  });

  it('keeps order, drops repeats and honours the length limit', () => {
    const longest = 'a'.repeat(MCP_OAUTH_MAX_SCOPE_CHARACTERS);
    const tooLong = 'a'.repeat(MCP_OAUTH_MAX_SCOPE_CHARACTERS + 1);
    expect(unionScopes(['b', 'a'], ['a', 'c', tooLong, longest])).toEqual(['b', 'a', 'c', longest]);
  });

  it('splits a space separated value and ignores empty parts', () => {
    expect(splitScopes('read  write read')).toEqual(['read', 'write']);
    expect(splitScopes(undefined)).toEqual([]);
  });
});
