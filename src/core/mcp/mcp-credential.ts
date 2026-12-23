import { createHash } from 'node:crypto';
import path from 'node:path';

import {
  MCP_CREDENTIAL_MASK,
  MCP_CREDENTIAL_MAX_LENGTH,
  MCP_CREDENTIAL_MIN_LENGTH,
  MCP_CREDENTIAL_SECRET_PREFIX,
} from './mcp-credential.constants';
import { mcpServerFingerprint } from './mcp-fingerprint';

import type { McpCredentialProblem } from './mcp-credential.types';
import type { McpServerConfig } from './mcp.types';

/**
 * A repository or plugin server is the same server only in the folder it was
 * entered for, and so is a local one the user starts from a relative folder:
 * the same words in another repository can start another program.
 */
function belongsToWorkspace(server: McpServerConfig): boolean {
  if (server.origin !== 'user') return true;
  return server.transport === 'stdio' && server.cwd !== undefined && !path.isAbsolute(server.cwd);
}

/**
 * Names one exact server: its name, origin, token placement, and its address or
 * its whole command (program, arguments, variables, folder). Any change gives
 * another digest, so the saved token is not found and is not sent.
 */
export function mcpCredentialDigest(
  server: McpServerConfig,
  workspaceRoot: string | undefined,
): string {
  const target: McpServerConfig = server.transport === 'http' ? { ...server, headers: {} } : server;
  const scope = belongsToWorkspace(server) ? ['workspace', workspaceRoot ?? ''] : ['user'];
  return createHash('sha256')
    .update(JSON.stringify([mcpServerFingerprint(target), ...scope]))
    .digest('hex');
}

export function mcpCredentialKey(
  server: McpServerConfig,
  workspaceRoot: string | undefined,
): string {
  return `${MCP_CREDENTIAL_SECRET_PREFIX}${server.name}.${mcpCredentialDigest(server, workspaceRoot)}`;
}

/** Why a value cannot be a token, or undefined when it can. Never quotes the value. */
export function mcpCredentialProblem(value: string): McpCredentialProblem | undefined {
  if (value.length === 0) return 'empty';
  if (value.length > MCP_CREDENTIAL_MAX_LENGTH) return 'too-long';
  // Visible ASCII only: a line break or a space could end a header early.
  if (!/^[\x21-\x7e]+$/u.test(value)) return 'characters';
  return value.length < MCP_CREDENTIAL_MIN_LENGTH ? 'too-short' : undefined;
}

/** The spellings a server is likely to echo a token in, longest first. */
function spellings(secret: string): string[] {
  const bytes = Buffer.from(secret, 'utf8');
  const forms = new Set([
    secret,
    JSON.stringify(secret).slice(1, -1),
    encodeURIComponent(secret),
    bytes.toString('base64'),
    bytes.toString('base64url'),
  ]);
  return [...forms].sort((left, right) => right.length - left.length);
}

/** What `Authorization: Basic` encodes (RFC 7617). */
export function basicPair(username: string, token: string): string {
  return `${username}:${token}`;
}

/**
 * A function that hides every one of `secrets` in text. The longest spelling goes
 * first, so one that holds another is hidden whole.
 */
export function mcpCredentialMask(...secrets: readonly string[]): (text: string) => string {
  const forms = [...new Set(secrets.flatMap(spellings))].sort(
    (left, right) => right.length - left.length,
  );
  return (text) =>
    forms.reduce((masked, form) => masked.split(form).join(MCP_CREDENTIAL_MASK), text);
}

/** The same value with every string and key in it masked. */
export function maskDeep(value: unknown, mask: (text: string) => string): unknown {
  if (typeof value === 'string') return mask(value);
  if (Array.isArray(value)) return value.map((entry: unknown) => maskDeep(entry, mask));
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, entry]: [string, unknown]) => [
      mask(key),
      maskDeep(entry, mask),
    ]),
  );
}
