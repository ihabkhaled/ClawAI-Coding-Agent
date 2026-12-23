import {
  authorizationCodeBody,
  buildAuthorizationUrl,
  isTokenFresh,
  needsDiscovery,
  parseTokenResponse,
  refreshTokenBody,
  storedTokenSetSchema,
  tokenSecretKey,
} from '../core/mcp/mcp-oauth';
import { assertResponseIssuer } from '../core/mcp/mcp-oauth-discovery';
import { clientAuthentication } from '../core/mcp/mcp-oauth-registration';
import { missingScopes, splitScopes, unionScopes } from '../core/mcp/mcp-oauth-scopes';
import { MCP_OAUTH_MAX_STEP_UP_SCOPES } from '../core/mcp/mcp-oauth.constants';
import { MCP_OAUTH_TIMEOUT_MS } from '../core/mcp/mcp.constants';
import { createVscodeAuthorizationRequest } from '../core/vscode-authorization';
import { oauthDeadline, readOAuthJson } from '../infrastructure/mcp/mcp-oauth-response';
import { systemHostLookup } from '../infrastructure/plugin-network-guard';

import { McpOAuthClients } from './mcp-oauth-service-clients';
import { configuredEndpoints, discoverEndpoints } from './mcp-oauth-service-discovery';

import type { McpAuthChallenge, McpOAuthClient } from '../core/mcp/mcp-oauth.types';
import type { McpHttpServerConfig, McpOAuthConfig, McpTokenSet } from '../core/mcp/mcp.types';
import type { McpTokenProvider } from '../infrastructure/mcp/mcp-transport.types';
import type {
  McpAuthorizationCallback,
  McpClientRequest,
  McpOAuthDependencies,
  McpOAuthNetwork,
  McpResolvedEndpoints,
  McpSignInReason,
} from './mcp-oauth-service.types';

/** The sign-in server of a configured client id is not the one its tokens came from. */
class McpIssuerChangedError extends Error {
  constructor(server: string) {
    super(
      `The authorization server of MCP server "${server}" changed, so its stored sign-in was dropped. Check oauth.clientId, then try again.`,
    );
    this.name = 'McpIssuerChangedError';
  }
}

/** The token endpoint said no. Carries the status only, never the answer. */
class McpExchangeRefusedError extends Error {
  constructor(readonly status: number) {
    super(`MCP token endpoint answered HTTP ${String(status)}`);
    this.name = 'McpExchangeRefusedError';
  }
}

/**
 * OAuth 2.1 authorization code with PKCE for MCP servers that ask for it.
 *
 * The browser returns to a one-shot loopback listener on 127.0.0.1, the same
 * mechanism the ClawAI sign-in uses, never to the `vscode://` handler — see
 * docs/adr/0002-mcp-oauth-uses-the-loopback-callback.md. Without a configured
 * client id the authorization server is discovered and registers one, see
 * docs/adr/0015-mcp-oauth-discovery-and-dynamic-registration.md. Tokens and
 * client secrets live only in SecretStorage; nothing here logs or returns one
 * except to the transport that sends it.
 */
export class McpOAuthService {
  private readonly inFlight = new Map<string, Promise<string | undefined>>();
  private readonly network: McpOAuthNetwork;
  private readonly clients: McpOAuthClients;

  constructor(private readonly deps: McpOAuthDependencies) {
    this.network = { fetch: deps.fetch, lookup: deps.resolve ?? systemHostLookup };
    this.clients = new McpOAuthClients(deps.secrets, this.network, deps.now, deps.askClientSecret);
  }

  tokenProvider(server: McpHttpServerConfig): McpTokenProvider {
    return {
      current: (signal) => this.current(server, signal),
      renew: (signal, challenge) =>
        this.singleFlight(tokenSecretKey(server), () => this.renew(server, challenge, signal)),
      stepUp: (challenge, signal) =>
        this.singleFlight(`${tokenSecretKey(server)} ${challenge.scopes.join(' ')}`, () =>
          this.stepUp(server, challenge, signal),
        ),
    };
  }

  /** Drops the tokens, and the client that was registered for them. */
  async forget(server: McpHttpServerConfig): Promise<void> {
    const issuer = (await this.read(server))?.issuer;
    await this.deps.secrets.delete(tokenSecretKey(server));
    if (issuer !== undefined) await this.clients.forget(server, issuer);
  }

  private async current(
    server: McpHttpServerConfig,
    signal?: AbortSignal,
  ): Promise<string | undefined> {
    const stored = await this.read(server);
    if (stored === undefined) return undefined;
    if (isTokenFresh(stored, this.deps.now())) return stored.accessToken;
    if (stored.refreshToken === undefined || server.oauth === undefined) return undefined;
    return this.singleFlight(tokenSecretKey(server), () =>
      this.refreshOrUndefined(server, stored, undefined, signal),
    );
  }

  private async renew(
    server: McpHttpServerConfig,
    challenge: McpAuthChallenge | undefined,
    signal?: AbortSignal,
  ): Promise<string | undefined> {
    if (server.oauth === undefined) return undefined;
    const stored = await this.read(server);
    if (stored?.refreshToken !== undefined) {
      const refreshed = await this.refreshOrUndefined(server, stored, challenge, signal);
      if (refreshed !== undefined) return refreshed;
    }
    const granted = stored?.scopes ?? [];
    return this.authorize(server, server.oauth, { challenge, granted, addedScopes: [] }, signal);
  }

  /**
   * A 403 that names missing scopes. Nothing is granted silently: the question
   * before the sign-in shows them. `undefined` keeps the refusal: a "no", or a
   * server that asks for what the last sign-in already requested, which would
   * only repeat.
   */
  private async stepUp(
    server: McpHttpServerConfig,
    challenge: McpAuthChallenge,
    signal?: AbortSignal,
  ): Promise<string | undefined> {
    const { oauth } = server;
    const stored = await this.read(server);
    if (oauth === undefined || stored === undefined) return undefined;
    const requested = stored.scopes ?? configuredScopes(oauth);
    const addedScopes = missingScopes(requested, challenge.scopes);
    if (addedScopes.length === 0 || addedScopes.length > MCP_OAUTH_MAX_STEP_UP_SCOPES) {
      return undefined;
    }
    const granted = [...requested, ...addedScopes];
    return this.authorize(server, oauth, { challenge, granted, addedScopes }, signal);
  }

  private async refreshOrUndefined(
    server: McpHttpServerConfig,
    stored: McpTokenSet,
    challenge: McpAuthChallenge | undefined,
    signal?: AbortSignal,
  ): Promise<string | undefined> {
    const { oauth } = server;
    const { refreshToken } = stored;
    if (oauth === undefined || refreshToken === undefined) return undefined;
    try {
      const endpoints = await this.endpoints(server, oauth, challenge, signal);
      assertSameIssuer(server, stored, endpoints);
      const client = await this.clients.current(server, oauth, endpoints);
      if (client === undefined) throw new Error('The registered MCP client is gone');
      const tokens = await this.exchange(
        endpoints,
        client,
        (own) => refreshTokenBody(refreshToken, endpoints.resource, own),
        refreshToken,
        signal,
      );
      await this.write(server, tokens, endpoints, stored.scopes);
      return tokens.accessToken;
    } catch (error: unknown) {
      // A refused refresh means the grant is gone; the caller falls back to a
      // fresh authorization, and the stale set is dropped so it is not retried.
      await this.forget(server);
      // A configured client id belongs to one authorization server, so the user is told.
      if (error instanceof McpIssuerChangedError && oauth.clientId !== undefined) throw error;
      return undefined;
    }
  }

  /** Undefined when the user said no; nothing was opened or registered then. */
  private async authorize(
    server: McpHttpServerConfig,
    oauth: McpOAuthConfig,
    reason: McpSignInReason,
    signal?: AbortSignal,
  ): Promise<string | undefined> {
    const endpoints = await this.endpoints(server, oauth, reason.challenge, signal);
    const configured = configuredScopes(oauth);
    const asked = configured.length > 0 ? configured : endpoints.scopes;
    const scopes = unionScopes(reason.granted, asked);
    const { codeChallenge, codeVerifier, state } = createVscodeAuthorizationRequest();
    const callback = await this.listen(state, oauth.callbackPort);
    try {
      const redirectUri =
        this.deps.resolveCallbackUri === undefined
          ? callback.callbackUri
          : await this.deps.resolveCallbackUri(callback.callbackUri);
      const request = { server, oauth, endpoints, redirectUri, scopes, signal };
      if (!(await this.confirm(request, reason.addedScopes))) return undefined;
      const client = await this.clients.forSignIn(request);
      if (client === undefined) return undefined;
      signal?.throwIfAborted();
      const url = buildAuthorizationUrl({
        endpoint: endpoints.authorizationEndpoint,
        clientId: client.clientId,
        resource: endpoints.resource,
        scopes,
        redirectUri,
        codeChallenge,
        state,
      });
      if (!(await this.deps.openBrowser(url))) {
        throw new Error('VS Code could not open the MCP authorization page');
      }
      const code = await withDeadline(callback.waitForCallback(), MCP_OAUTH_TIMEOUT_MS, signal);
      // Before the code goes anywhere: another server's answer must not reach this one.
      assertResponseIssuer(endpoints, callback.responseIssuer);
      const tokens = await this.redeem(request, client, code, codeVerifier);
      callback.confirmAuthorization();
      return tokens.accessToken;
    } catch (error: unknown) {
      callback.rejectAuthorization();
      throw error;
    } finally {
      callback.dispose();
    }
  }

  private async listen(state: string, port: number | undefined): Promise<McpAuthorizationCallback> {
    try {
      return await this.deps.callbacks.open(state, port);
    } catch (error: unknown) {
      const code = error instanceof Error && 'code' in error ? error.code : undefined;
      if (port === undefined || (code !== 'EADDRINUSE' && code !== 'EACCES')) throw error;
      throw new Error(
        `Port ${String(port)} (oauth.callbackPort) is not free, so the MCP sign-in did not start. Close the program that uses it, or register another port.`,
        { cause: error },
      );
    }
  }

  /** The user sees where the browser goes before it opens, and before anything is registered. */
  private confirm(request: McpClientRequest, addedScopes: readonly string[]): Promise<boolean> {
    const { server, oauth, endpoints, redirectUri } = request;
    return this.deps.confirmSignIn({
      server: server.name,
      url: server.url,
      signInHost: new URL(endpoints.authorizationEndpoint).host,
      addedScopes,
      ...(oauth.clientId === undefined ? {} : { redirectUri }),
    });
  }

  private async redeem(
    request: McpClientRequest,
    client: McpOAuthClient,
    code: string,
    codeVerifier: string,
  ): Promise<McpTokenSet> {
    const { server, endpoints, redirectUri, scopes, signal } = request;
    const { resource } = endpoints;
    try {
      const tokens = await this.exchange(
        endpoints,
        client,
        (own) => authorizationCodeBody({ code, codeVerifier, redirectUri, resource, client: own }),
        undefined,
        signal,
      );
      await this.clients.remember(request, client);
      await this.write(server, tokens, endpoints, scopes);
      return tokens;
    } catch (error: unknown) {
      // An outage says nothing about the client; a refusal may mean a mistyped secret.
      if (error instanceof McpExchangeRefusedError && error.status < 500) {
        await this.clients.reject(request);
      }
      throw error;
    }
  }

  private async endpoints(
    server: McpHttpServerConfig,
    oauth: McpOAuthConfig,
    challenge: McpAuthChallenge | undefined,
    signal?: AbortSignal,
  ): Promise<McpResolvedEndpoints> {
    if (!needsDiscovery(oauth)) {
      return configuredEndpoints(this.network, server, oauth, challenge);
    }
    return discoverEndpoints(this.network, server, oauth, challenge, signal);
  }

  private async exchange(
    endpoints: McpResolvedEndpoints,
    client: McpOAuthClient,
    body: (own: Readonly<Record<string, string>>) => string,
    previousRefreshToken: string | undefined,
    signal?: AbortSignal,
  ): Promise<McpTokenSet> {
    const own = clientAuthentication(client);
    const pin = await endpoints.approveToken();
    const init: RequestInit = {
      method: 'POST',
      headers: {
        ...own.headers,
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: body(own.parameters),
      redirect: 'error',
      signal: oauthDeadline(signal),
    };
    const response = await this.deps.fetch(endpoints.tokenEndpoint, init, pin);
    // The body of a failed exchange is not read into the error: token
    // endpoints echo request parameters, and the request carried a secret.
    if (!response.ok) {
      await response.body?.cancel();
      throw new McpExchangeRefusedError(response.status);
    }
    return parseTokenResponse(await readOAuthJson(response), this.deps.now(), previousRefreshToken);
  }

  private async read(server: McpHttpServerConfig): Promise<McpTokenSet | undefined> {
    const raw = await this.deps.secrets.get(tokenSecretKey(server));
    if (raw === undefined) return undefined;
    try {
      const parsed: unknown = JSON.parse(raw);
      return storedTokenSetSchema.parse(parsed);
    } catch {
      return undefined;
    }
  }

  private async write(
    server: McpHttpServerConfig,
    tokens: McpTokenSet,
    { issuer }: McpResolvedEndpoints,
    scopes: readonly string[] | undefined,
  ): Promise<void> {
    const bound: McpTokenSet = { ...tokens, issuer, scopes };
    await this.deps.secrets.store(tokenSecretKey(server), JSON.stringify(bound));
  }

  private singleFlight(
    key: string,
    task: () => Promise<string | undefined>,
  ): Promise<string | undefined> {
    const existing = this.inFlight.get(key);
    if (existing !== undefined) return existing;
    const running = task().finally(() => this.inFlight.delete(key));
    this.inFlight.set(key, running);
    return running;
  }
}

function configuredScopes(oauth: McpOAuthConfig): readonly string[] {
  return splitScopes(oauth.scopes.join(' '));
}

/**
 * A refresh token goes back only to the server that issued it. A set stored
 * before issuers were recorded came from the MCP server's own origin.
 */
function assertSameIssuer(
  server: McpHttpServerConfig,
  stored: McpTokenSet,
  endpoints: McpResolvedEndpoints,
): void {
  if (endpoints.issuer === undefined) return;
  if (stored.issuer === undefined) {
    if (endpoints.fromServerOrigin) return;
    throw new Error('The stored MCP sign-in does not say who issued it');
  }
  if (stored.issuer !== endpoints.issuer) throw new McpIssuerChangedError(server.name);
}

function withDeadline<T>(promise: Promise<T>, timeoutMs: number, signal?: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('MCP authorization timed out'));
    }, timeoutMs);
    timer.unref();
    const aborted = (): void => {
      reject(new Error('MCP authorization was cancelled'));
    };
    signal?.addEventListener('abort', aborted, { once: true });
    promise.then(resolve, reject).finally(() => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', aborted);
    });
  });
}
