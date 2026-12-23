import { mcpCredentialProblem } from '../core/mcp/mcp-credential';
import {
  clientSecretKey,
  isClientUsable,
  parseRegistration,
  preferredAuthMethod,
  registeredClientSchema,
  registrationBody,
  registrationErrorCode,
  secretAuthMethod,
  typedSecretKey,
} from '../core/mcp/mcp-oauth-registration';
import { oauthDeadline, readOAuthJson } from '../infrastructure/mcp/mcp-oauth-response';

import type { McpOAuthClient } from '../core/mcp/mcp-oauth.types';
import type { McpHttpServerConfig, McpOAuthConfig } from '../core/mcp/mcp.types';
import type {
  McpClientRequest,
  McpClientSecretRequest,
  McpOAuthNetwork,
  McpResolvedEndpoints,
  McpSecretStore,
} from './mcp-oauth-service.types';

/**
 * The OAuth clients this extension speaks for: the configured one, or one the
 * authorization server registered (RFC 7591).
 *
 * A registered client is stored per server URL and issuer, in SecretStorage
 * only, because it may carry a secret. Another issuer finds nothing and gets a
 * registration of its own. A secret the user typed for a configured client id is
 * kept the same way, bound to that client, server and authorization server.
 */
export class McpOAuthClients {
  constructor(
    private readonly secrets: McpSecretStore,
    private readonly network: McpOAuthNetwork,
    private readonly now: () => number,
    private readonly askSecret?: (request: McpClientSecretRequest) => Promise<string | undefined>,
  ) {}

  /** The client a stored refresh token belongs to; undefined asks for a new sign-in. */
  async current(
    server: McpHttpServerConfig,
    oauth: McpOAuthConfig,
    endpoints: McpResolvedEndpoints,
  ): Promise<McpOAuthClient | undefined> {
    const { issuer } = endpoints;
    if (oauth.clientId !== undefined) {
      if (oauth.clientSecretRequired !== true) {
        return { clientId: oauth.clientId, authMethod: 'none' };
      }
      const secret = await this.secrets.get(typedSecretKey(server, oauth, issuer));
      if (secret === undefined || mcpCredentialProblem(secret) !== undefined) return undefined;
      return secretClient(oauth.clientId, secret, endpoints);
    }
    if (issuer === undefined) return undefined;
    const stored = await this.read(server, issuer);
    return stored !== undefined && isClientUsable(stored, issuer, this.now()) ? stored : undefined;
  }

  /**
   * The client for a browser sign-in. The callback port changes each time and
   * many servers compare the whole redirect address, so a stored client is used
   * again only for the very address it was registered with. Undefined when the
   * user was asked for a client secret and backed out.
   */
  async forSignIn(request: McpClientRequest): Promise<McpOAuthClient | undefined> {
    const { server, oauth, endpoints, redirectUri } = request;
    const known = await this.current(server, oauth, endpoints);
    if (known !== undefined) {
      const { registration } = known;
      if (registration === undefined || registration.redirectUri === redirectUri) return known;
    }
    return oauth.clientId === undefined
      ? this.register(request)
      : this.withTypedSecret(request, oauth.clientId);
  }

  /** Called once the client was good for a token, so a failed sign-in replaces nothing. */
  async remember(request: McpClientRequest, client: McpOAuthClient): Promise<void> {
    const { server, oauth, endpoints } = request;
    if (client.registration !== undefined) {
      const key = clientSecretKey(server, client.registration.issuer);
      await this.secrets.store(key, JSON.stringify(client));
    } else if (client.clientSecret !== undefined) {
      const key = typedSecretKey(server, oauth, endpoints.issuer);
      await this.secrets.store(key, client.clientSecret);
    }
  }

  /** The provider refused the client, so a typed secret is asked for again next time. */
  async reject({ server, oauth, endpoints }: McpClientRequest): Promise<void> {
    if (oauth.clientSecretRequired !== true) return;
    await this.secrets.delete(typedSecretKey(server, oauth, endpoints.issuer));
  }

  async forget(server: McpHttpServerConfig, issuer: string): Promise<void> {
    await this.secrets.delete(clientSecretKey(server, issuer));
  }

  private async read(
    server: McpHttpServerConfig,
    issuer: string,
  ): Promise<McpOAuthClient | undefined> {
    const raw = await this.secrets.get(clientSecretKey(server, issuer));
    if (raw === undefined) return undefined;
    try {
      const parsed: unknown = JSON.parse(raw);
      return registeredClientSchema.parse(parsed);
    } catch {
      return undefined;
    }
  }

  private async withTypedSecret(
    { server, endpoints }: McpClientRequest,
    clientId: string,
  ): Promise<McpOAuthClient | undefined> {
    if (this.askSecret === undefined) {
      throw new Error(
        `MCP server "${server.name}" needs a client secret, which can be entered in the editor only.`,
      );
    }
    const tokenHost = new URL(endpoints.tokenEndpoint).host;
    const secret = (await this.askSecret({ server, clientId, tokenHost }))?.trim();
    if (secret === undefined) return undefined;
    // Never quotes the value.
    if (mcpCredentialProblem(secret) !== undefined) {
      throw new Error('The MCP client secret has a form no provider uses, so it was not sent');
    }
    return secretClient(clientId, secret, endpoints);
  }

  private async register(request: McpClientRequest): Promise<McpOAuthClient> {
    const { endpoints, redirectUri, scopes, server, signal } = request;
    const { issuer, registration } = endpoints;
    if (registration === undefined || issuer === undefined) {
      throw new Error(
        `MCP server "${server.name}" does not register clients by itself. Create an OAuth client with its provider and set oauth.clientId.`,
      );
    }
    const authMethod = preferredAuthMethod(endpoints.tokenAuthMethods);
    const pin = await registration.approve();
    const init: RequestInit = {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: registrationBody({ redirectUri, scopes, authMethod }),
      redirect: 'error',
      signal: oauthDeadline(signal),
    };
    const response = await this.network.fetch(registration.endpoint, init, pin);
    const answer = await readOAuthJson(response);
    if (!response.ok) {
      const code = registrationErrorCode(answer);
      throw new Error(
        `MCP authorization server refused to register this client: HTTP ${String(response.status)}${code === undefined ? '' : ` (${code})`}. You can set oauth.clientId instead.`,
      );
    }
    return parseRegistration(answer, { issuer, redirectUri, authMethod });
  }
}

function secretClient(
  clientId: string,
  clientSecret: string,
  endpoints: McpResolvedEndpoints,
): McpOAuthClient {
  return { clientId, clientSecret, authMethod: secretAuthMethod(endpoints.tokenAuthMethods) };
}
