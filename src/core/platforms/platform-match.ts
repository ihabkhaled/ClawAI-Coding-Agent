import { PLATFORM_PLACEHOLDER_PATTERN } from './platform-server.constants';

import type { McpServerConfig } from '../mcp/mcp.types';
import type { PlatformEntry } from './platform-catalog.types';

/**
 * Whether `value` is `template` with every `{id}` replaced by some text that
 * holds none of `stop`. Plain searching, no compiled expression.
 */
function fits(template: string, value: string, stop: string): boolean {
  // Splitting on a pattern with one group alternates literal text and input ids.
  const literals = template
    .split(PLATFORM_PLACEHOLDER_PATTERN)
    .filter((_part, index) => index % 2 === 0);
  const [first = '', ...others] = literals;
  if (others.length === 0) return value === template;
  if (!value.startsWith(first)) return false;
  let at = first.length;
  for (const [index, literal] of others.entries()) {
    const last = index === others.length - 1;
    const next = last ? value.length - literal.length : value.indexOf(literal, at + 1);
    if (next <= at || !value.startsWith(literal, next)) return false;
    if (Array.from(value.slice(at, next)).some((character) => stop.includes(character)))
      return false;
    at = next + literal.length;
  }
  return at === value.length;
}

/** Whether the server signs in the way the catalogue says, so a bare address of the user's is not ours. */
function signsInLike(entry: PlatformEntry, server: McpServerConfig): boolean {
  const { signIn } = entry;
  const oauth = server.transport === 'http' ? server.oauth : undefined;
  if (signIn.kind === 'oauth') {
    return (
      server.credential === undefined &&
      oauth !== undefined &&
      (oauth.clientId !== undefined) === signIn.needsClientId
    );
  }
  if (signIn.kind === 'token') {
    return oauth === undefined && server.credential?.placement.in === signIn.placement.in;
  }
  return oauth === undefined && server.credential === undefined;
}

/** The variables of a local server: the same names, each with the value the catalogue gives. */
function sameVariables(
  variables: Readonly<Record<string, string>>,
  server: Extract<McpServerConfig, { transport: 'stdio' }>,
): boolean {
  const names = Object.keys(variables);
  return (
    names.length === Object.keys(server.env).length &&
    names.every((name) => fits(variables[name] ?? '', server.env[name] ?? '\u0000', ''))
  );
}

/**
 * Whether a configured server is still what the catalogue would write for this
 * platform. It decides from the setting alone, so it holds after a reinstall
 * and on another computer, and an entry the user wrote or changed is told apart:
 * the address or command, the variables and the way it signs in must all agree.
 */
export function matchesPlatform(entry: PlatformEntry, server: McpServerConfig): boolean {
  const { transport } = entry;
  if (!signsInLike(entry, server)) return false;
  if (transport.kind === 'http') {
    return (
      server.transport === 'http' &&
      [transport.url, ...(entry.previousUrls ?? [])].some((url) => fits(url, server.url, '/?#@\\'))
    );
  }
  return (
    server.transport === 'stdio' &&
    server.command === transport.command &&
    server.args.length === transport.args.length &&
    transport.args.every((template, index) => fits(template, server.args[index] ?? '', '')) &&
    sameVariables(transport.env ?? {}, server)
  );
}
