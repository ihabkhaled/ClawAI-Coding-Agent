import { homedir } from 'node:os';
import path from 'node:path';

import { McpClient } from './mcp-client';
import { credentialMask, savedCredential, tokenHeaders } from './mcp-credential-connection';
import { McpHttpTransport } from './mcp-http-transport';
import { McpMaskedTransport } from './mcp-masked-transport';
import { guardedMcpFetch } from './mcp-pinned-fetch';
import { McpStdioTransport } from './mcp-stdio-transport';

import type { McpServerConfig, McpStdioServerConfig, McpTransport } from '../../core/mcp/mcp.types';
import type { McpConnectionDependencies } from './mcp-connection-factory.types';
import type { McpTokenProvider } from './mcp-transport.types';

const anonymous: McpTokenProvider = {
  current: () => Promise.resolve(undefined),
  renew: () => Promise.resolve(undefined),
};

/**
 * Where a stdio server starts. A workspace-declared `cwd` must stay inside the
 * workspace; a user-level one may be anywhere, because the user wrote it. A
 * user-level server that gets a saved token starts in the home folder unless it
 * names a folder: a package runner looks in its own folder first, and an open
 * repository must not be able to supply the program that receives the token.
 */
export function resolveStdioCwd(
  server: McpStdioServerConfig,
  workspaceRoot: string | undefined,
): string | undefined {
  if (server.cwd === undefined) {
    return server.origin === 'user' && server.credential !== undefined ? homedir() : workspaceRoot;
  }
  if (server.origin === 'user' && path.isAbsolute(server.cwd)) return server.cwd;
  if (workspaceRoot === undefined) throw new Error('MCP server cwd needs an open workspace');
  const resolved = path.resolve(workspaceRoot, server.cwd);
  const relative = path.relative(workspaceRoot, resolved);
  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new Error(`MCP server "${server.name}" cwd leaves the workspace`);
  }
  return resolved;
}

/** Async, so a server that cannot be started is a rejection like any other failure. */
export async function connectMcpServer(
  server: McpServerConfig,
  deps: McpConnectionDependencies,
  signal?: AbortSignal,
): Promise<McpClient> {
  const token = await savedCredential(server, deps.credentials);
  const mask = credentialMask(server, token);
  const masked = (transport: McpTransport): McpTransport =>
    mask === undefined ? transport : new McpMaskedTransport(transport, mask);
  if (server.transport === 'stdio') {
    const transport = McpStdioTransport.start({
      command: server.command,
      args: server.args,
      env:
        server.credential === undefined || token === undefined
          ? server.env
          : { ...server.env, [server.credential.placement.name]: token },
      cwd: resolveStdioCwd(server, deps.workspaceRoot()),
      mask,
    });
    return McpClient.connect(masked(transport), deps.clientVersion, signal);
  }
  const tokens = server.oauth === undefined ? anonymous : deps.tokens(server);
  const transport = new McpHttpTransport(
    {
      url: server.url,
      headers: { ...server.headers, ...tokenHeaders(server, token) },
      ...(token === undefined ? {} : { savedToken: { server: server.name } }),
    },
    tokens,
    deps.fetch ?? guardedMcpFetch(deps.lookup),
  );
  return McpClient.connect(masked(transport), deps.clientVersion, signal);
}
