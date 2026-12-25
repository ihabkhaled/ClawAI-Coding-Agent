import { z } from 'zod';

import { accessTokenNeedsRefresh } from '../core/access-token-expiry';
import { ACCESS_TOKEN_REFRESH_SKEW_MS } from '../core/access-token-expiry.constants';
import { clawFetch } from '../core/client-version';
import { joinApiUrl, normalizeBackendUrl } from '../core/configuration';
import { isPasswordChangeRequired } from '../core/password-change';
import { parseRetryAfter } from '../core/retry-after';
import { type SessionVault, type TokenPair } from '../core/session-vault';

import { type AgentKeyRequester } from './agent-remote-client';
import {
  BackendRequestError,
  BackendSessionChangedError,
  bindBackendSession,
  isBackendSessionBoundaryError,
} from './backend-errors';
import { fetchLease } from './backend-fetch';
import { parseBackendResponse, throwBackendResponseError } from './backend-response';
import { retryClassFor, withBackendRetries } from './backend-retry';
import { BackendRuntimeClient } from './backend-runtime-client';
import {
  entitlementsSchema,
  messageSchema,
  parallelResponseSchema,
  refreshResultSchema,
  usageSchema,
  userProfileSchema,
  vscodeAuthorizationInitResultSchema,
  type ChatMessage,
  type ChatThread,
  type ConnectorModel,
  type Entitlements,
  type LocalFrontierModel,
  type LocalOllamaModel,
  type FeedbackTicket,
  type OrganizationPolicy,
  type ParallelResponse,
  type RouterModel,
  type Usage,
  type UploadedFile,
} from './contracts';
import { submitFeedback, type FeedbackSubmission } from './feedback-client';
import { deleteFile, uploadFile } from './file-client';
import { type IntegrationRequester } from './integration-contracts';
import { fetchModelAccess } from './model-access-client';
import { type ModelAccessEntry, type ModelAccessQuery } from './model-access-client.types';
import { modelCatalogClient, type Requester } from './model-catalog-client';
import { fetchOrganizationPolicy } from './organization-policy-client';
import { type RemoteRequester } from './remote-session-client';
import { type ResearchRequester } from './research-client';
import { discardResponseBody, responseWithIdleTimeout, type ResponseLease } from './response-lease';
import { SessionRefresher } from './session-refresher';
import {
  createThread,
  listMessages,
  listThreads,
  rewindThread,
  updateThread,
  type ThreadCreateInput,
  type ThreadPatch,
} from './thread-client';
import { retentionRequestHeaders } from './zero-retention-guard';

import type { ChatAttachment } from '../core/chat-attachment';
import type { ThreadRewindResult } from '../core/conversation-rewind.types';
import type { ToolResult } from '../core/runtime/runtime-tool-contracts';
import type {
  BackendClientOptions,
  CompareRequest,
  MessageRequest,
  RuntimeCommandBinding,
  RuntimeMutationAck,
  RuntimeStartAck,
  RuntimeStartRequest,
} from './backend-client.types';
import type { BackendRetryRequest, BackendRetryTuning } from './backend-retry.types';

export {
  BackendRequestError,
  BackendSessionChangedError,
  BackendSessionExpiredError,
} from './backend-errors';

export class BackendClient {
  private readonly backendUrl: string;
  private readonly clientName: string;
  private readonly fetcher: typeof fetch;
  private readonly sessionVault: SessionVault;
  private readonly timeoutMs: number;
  private readonly runtime: BackendRuntimeClient;
  private readonly refresher = new SessionRefresher((signal) => this.performRefresh(signal));
  private readonly retryTuning: BackendRetryTuning | undefined;
  private boundSessionId: string | null = null;
  // Which account the bound session belongs to. Set the first time this client
  // binds and used to tell the same user re-authorizing in another window from
  // a different account taking over the shared session slot.
  private boundAccountId: string | undefined = undefined;

  constructor(options: BackendClientOptions) {
    this.backendUrl = normalizeBackendUrl(options.backendUrl);
    this.clientName = options.clientName ?? 'ClawAI for VS Code';
    this.fetcher = clawFetch(options.fetcher);
    this.sessionVault = options.sessionVault;
    this.timeoutMs = options.timeoutMs;
    this.retryTuning = options.retry;
    this.runtime = new BackendRuntimeClient(
      (path, schema, requestOptions) => this.request(path, schema, requestOptions),
      (path, signal) => this.openAuthenticatedStream(path, signal),
    );
  }

  async initializeVscodeAuthorization(
    input: {
      callbackUri: string;
      state: string;
      codeChallenge: string;
    },
    signal?: AbortSignal,
  ): Promise<z.infer<typeof vscodeAuthorizationInitResultSchema>> {
    const response = await this.send('/auth/vscode/authorize/init', {
      auth: false,
      body: {
        ...input,
        clientName: this.clientName,
      },
      method: 'POST',
      ...(signal === undefined ? {} : { signal }),
    });
    return parseBackendResponse(response, vscodeAuthorizationInitResultSchema);
  }

  async exchangeVscodeAuthorization(
    code: string,
    codeVerifier: string,
    signal?: AbortSignal,
  ): Promise<TokenPair> {
    const response = await this.send('/auth/vscode/authorize/exchange', {
      auth: false,
      body: { code, codeVerifier },
      method: 'POST',
      ...(signal === undefined ? {} : { signal }),
    });
    const result = await parseBackendResponse(response, refreshResultSchema);
    return result.tokens;
  }

  /** Bind to a session from the shared vault, adopting a same-account rotation. */
  private bindSession(session: { accountId?: string; sessionId: string }): void {
    this.boundSessionId = bindBackendSession(this.boundSessionId, session.sessionId, {
      current: this.boundAccountId,
      incoming: session.accountId,
    });
    this.boundAccountId = session.accountId ?? this.boundAccountId;
  }

  async logout(): Promise<void> {
    this.refresher.abort(new Error('ClawAI session ended.'));
    const current = await this.sessionVault.loadBound(this.backendUrl);
    if (current === null) {
      return;
    }
    this.bindSession(current);
    const tokens = await this.sessionVault.clearIfSession(this.backendUrl, current.sessionId);
    if (tokens === null) {
      throw new BackendSessionChangedError();
    }
    const response = await this.send('/auth/logout', {
      accessToken: tokens.accessToken,
      auth: false,
      method: 'POST',
    });
    if (!response.response.ok && response.response.status !== 401) {
      await throwBackendResponseError(response);
      return;
    }
    await discardResponseBody(response);
  }

  async getProfile(): Promise<z.infer<typeof userProfileSchema>> {
    return this.request('/auth/me', userProfileSchema);
  }

  async getProfileWithAccessToken(
    accessToken: string,
    signal?: AbortSignal,
  ): Promise<z.infer<typeof userProfileSchema>> {
    const response = await this.send('/auth/me', {
      accessToken,
      auth: false,
      method: 'GET',
      ...(signal === undefined ? {} : { signal }),
    });
    return parseBackendResponse(response, userProfileSchema);
  }

  async getEntitlements(): Promise<Entitlements> {
    return this.request('/auth/me/entitlements', entitlementsSchema);
  }

  async getUsage(): Promise<Usage> {
    return this.request('/auth/me/usage', usageSchema);
  }

  getRuntimeProtocol(signal?: AbortSignal) {
    return this.runtime.getProtocol(signal);
  }

  async startRuntime(input: RuntimeStartRequest, signal?: AbortSignal): Promise<RuntimeStartAck> {
    return this.runtime.start(input, signal);
  }

  async submitRuntimeResult(
    binding: RuntimeCommandBinding,
    idempotencyKey: string,
    result: ToolResult,
    signal?: AbortSignal,
  ): Promise<RuntimeMutationAck> {
    return this.runtime.submitResult(binding, idempotencyKey, result, signal);
  }

  async steerRuntime(
    binding: RuntimeCommandBinding,
    steering: unknown,
    signal?: AbortSignal,
  ): Promise<RuntimeMutationAck> {
    return this.runtime.steer(binding, steering, signal);
  }

  async cancelRuntime(
    binding: RuntimeCommandBinding,
    idempotencyKey: string,
    signal?: AbortSignal,
  ): Promise<RuntimeMutationAck> {
    return this.runtime.cancel(binding, idempotencyKey, signal);
  }

  readonly loadRuntimeTools: BackendRuntimeClient['loadTools'] = (...args) =>
    this.runtime.loadTools(...args);

  async openRuntimeStream(
    binding: RuntimeCommandBinding,
    after: number,
    signal?: AbortSignal,
  ): Promise<Response> {
    return this.runtime.openStream(binding, after, signal);
  }

  /** The seam for calls that carry a method, a body or a signal. */
  private readonly optionsRequest = <T>(
    path: string,
    schema: z.ZodType<T>,
    options: { method: 'POST' | 'PATCH'; body: unknown; signal?: AbortSignal },
  ): Promise<T> => this.request(path, schema, options);

  private readonly catalogRequest: Requester = (path, schema) => this.request(path, schema);

  /** GET seam for the usage breakdown reads. See `usage-breakdown-client`. */
  readonly usageRequest: Requester = (path, schema) => this.request(path, schema);

  private readonly fileRequest = <T>(
    path: string,
    schema: z.ZodType<T>,
    options: { method: 'POST' | 'DELETE'; body?: unknown; signal?: AbortSignal },
  ): Promise<T> => this.request(path, schema, options);

  /** POST seam for the research endpoints. See `research-client`. */
  readonly researchPost: ResearchRequester = (path, schema, options) =>
    this.request(path, schema, options);

  /** POST seam for publishing a scrubbed file as a hosted page. See `artifact-client`. */
  readonly artifactPost: ResearchRequester = (path, schema, options) =>
    this.request(path, schema, options);

  /**
   * Agent-runtime seam: authenticates with an agent session key, or with none
   * for the public pairing routes. See `agent-remote-client`.
   */
  readonly agentKeyRequest: AgentKeyRequester = async (path, schema, sessionKey, options) =>
    parseBackendResponse(
      await this.send(path, {
        auth: false,
        ...(sessionKey === null ? {} : { accessToken: sessionKey }),
        method: options?.method ?? 'GET',
        ...(options?.body === undefined ? {} : { body: options.body }),
        ...(options?.signal === undefined ? {} : { signal: options.signal }),
      }),
      schema,
    );

  /** POST seam for file-service reads that store nothing. See `pdf-text-client`. */
  readonly filesPost: ResearchRequester = (path, schema, options) =>
    this.request(path, schema, options);

  /** Routines and review-comment seam. See `routine-client` and `review-action-client`. */
  /** Seam for threads and runner sessions started elsewhere. See `remote-session-client`. */
  readonly remoteRequest: RemoteRequester = (path, schema, options) =>
    this.request(path, schema, options);

  readonly integrationRequest: IntegrationRequester = (path, schema, options) =>
    this.request(path, schema, options);

  async getRouterModels(): Promise<RouterModel[]> {
    return modelCatalogClient.routerModels(this.catalogRequest);
  }

  async getConnectorModels(): Promise<ConnectorModel[]> {
    return modelCatalogClient.connectorModels(this.catalogRequest);
  }

  async getLocalOllamaModels(): Promise<LocalOllamaModel[]> {
    return modelCatalogClient.localOllamaModels(this.catalogRequest);
  }

  async getLocalFrontierModels(): Promise<LocalFrontierModel[]> {
    return modelCatalogClient.localFrontierModels(this.catalogRequest);
  }

  /** Cost band and availability per model, for the picker; empty when the backend cannot say. */
  readonly getModelAccess = (models: readonly ModelAccessQuery[]): Promise<ModelAccessEntry[]> =>
    fetchModelAccess(this.researchPost, models);

  authorizationUrl(path: string): string {
    return `${this.backendUrl}${path}`;
  }

  /**
   * F099: the signed-in access token, rotated first when it is about to
   * expire, for a runner's headless SDK run. Undefined when signed out.
   */
  async currentAccessToken(): Promise<string | undefined> {
    await this.ensureFreshSession();
    const session = await this.sessionVault.loadBound(this.backendUrl);
    return session?.tokens.accessToken;
  }

  /**
   * Rotates the session now, however fresh it is: a token signed before a
   * password change stays refused until a new one replaces it.
   */
  async renewSession(signal?: AbortSignal): Promise<void> {
    await this.refresher.run(signal);
  }

  async createThread(input: ThreadCreateInput): Promise<ChatThread> {
    return createThread(this.optionsRequest, input);
  }

  /** See `updateThread` for why this needed no new server contract. */
  async updateThread(threadId: string, patch: ThreadPatch): Promise<ChatThread> {
    return updateThread(this.optionsRequest, threadId, patch);
  }

  /** See `rewindThread` for the server contract. */
  async rewindThread(threadId: string, afterMessageId: string): Promise<ThreadRewindResult> {
    return rewindThread(this.optionsRequest, threadId, afterMessageId);
  }

  async listThreads(limit = 50): Promise<ChatThread[]> {
    return listThreads((path, schema) => this.request(path, schema), limit);
  }

  /** See `fetchOrganizationPolicy` for why a missing endpoint fails open. */
  async getOrganizationPolicy(): Promise<OrganizationPolicy | undefined> {
    return fetchOrganizationPolicy(this.catalogRequest);
  }

  /** See `submitFeedback` for why this one does not fail open. */
  async submitFeedback(submission: FeedbackSubmission): Promise<FeedbackTicket> {
    return submitFeedback(this.optionsRequest, submission);
  }
  async listMessages(threadId: string, limit = 100, before?: string): Promise<ChatMessage[]> {
    return listMessages((path, schema) => this.request(path, schema), threadId, limit, before);
  }

  async uploadFile(input: ChatAttachment, signal?: AbortSignal): Promise<UploadedFile> {
    return uploadFile(this.fileRequest, input, signal);
  }

  async deleteFile(id: string): Promise<void> {
    await deleteFile(this.fileRequest, id);
  }

  async sendMessage(input: MessageRequest, signal?: AbortSignal): Promise<ChatMessage> {
    return this.request('/chat-messages', messageSchema, {
      body: input,
      method: 'POST',
      ...(signal === undefined ? {} : { signal }),
    });
  }

  async compare(input: CompareRequest, signal?: AbortSignal): Promise<ParallelResponse> {
    return this.request('/chat-messages/parallel', parallelResponseSchema, {
      body: input,
      method: 'POST',
      ...(signal === undefined ? {} : { signal }),
    });
  }

  async cancelStream(threadId: string): Promise<void> {
    await this.request(
      `/chat-messages/stream/${encodeURIComponent(threadId)}/cancel`,
      z.unknown(),
      {
        method: 'POST',
      },
    );
  }

  async openStream(threadId: string, signal?: AbortSignal, replay = false): Promise<Response> {
    const path = `/chat-messages/stream/${encodeURIComponent(threadId)}?replay=${String(replay)}`;
    return this.openAuthenticatedStream(path, signal);
  }

  private async openAuthenticatedStream(path: string, signal?: AbortSignal): Promise<Response> {
    await this.ensureFreshSession(signal);
    let response = await this.send(path, {
      accept: 'text/event-stream',
      auth: true,
      method: 'GET',
      ...(signal === undefined ? {} : { signal }),
    });
    if (response.response.status === 401) {
      await discardResponseBody(response);
      await this.refresher.run(signal);
      response = await this.send(path, {
        accept: 'text/event-stream',
        auth: true,
        method: 'GET',
        ...(signal === undefined ? {} : { signal }),
      });
    }
    if (!response.response.ok) {
      await throwBackendResponseError(response);
    }
    const streamResponse = responseWithIdleTimeout(response.response, this.timeoutMs, signal);
    response.release();
    return streamResponse;
  }

  private async request<T>(
    path: string,
    schema: z.ZodType<T>,
    options: {
      method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
      body?: unknown;
      retry?: BackendRetryRequest;
      signal?: AbortSignal;
      timeoutMs?: number;
    } = {},
  ): Promise<T> {
    const method = options.method ?? 'GET';
    const once = (): Promise<T> => this.requestOnce(path, schema, { ...options, method });
    const retryClass = retryClassFor(method, options.retry, options.body);
    if (retryClass === undefined) return once();
    return withBackendRetries(retryClass, once, options.signal, this.retryTuning);
  }

  private async requestOnce<T>(
    path: string,
    schema: z.ZodType<T>,
    options: {
      method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
      body?: unknown;
      signal?: AbortSignal;
      timeoutMs?: number;
    },
  ): Promise<T> {
    await this.ensureFreshSession(options.signal);
    const attempt = {
      auth: true as const,
      method: options.method,
      ...(options.body === undefined ? {} : { body: options.body }),
      ...(options.signal === undefined ? {} : { signal: options.signal }),
      ...(options.timeoutMs === undefined ? {} : { timeoutMs: options.timeoutMs }),
    };
    let response = await this.send(path, attempt);
    if (response.response.status === 401) {
      await discardResponseBody(response);
      await this.refresher.run(options.signal);
      response = await this.send(path, attempt);
    }
    const retryAfter = response.response.headers.get('retry-after');
    try {
      return await parseBackendResponse(response, schema);
    } catch (error: unknown) {
      if (error instanceof BackendRequestError && error.retryAfterMs === undefined) {
        error.retryAfterMs = parseRetryAfter(retryAfter);
      }
      throw error;
    }
  }

  /**
   * Rotate the session before it can fail, not after it already has.
   *
   * Reacting to a 401 alone left a hole nothing could close: an agent run in
   * flight would spend a request on the failure, and any refresh that lost its
   * race dropped the panel to "Connect to ClawAI" with the run still going. A
   * request that is about to travel on a nearly dead access token rotates it
   * first, so the expiry is never observed by the backend or the user.
   *
   * A rotation that fails for a transient reason is swallowed on purpose: the
   * current token has not expired yet, the request is still worth sending, and
   * the 401 path retries the rotation if it turns out it was needed. Only a
   * genuinely dead session propagates, because that one needs sign-in.
   */
  private async ensureFreshSession(signal?: AbortSignal): Promise<void> {
    const session = await this.sessionVault.loadBound(this.backendUrl);
    if (session === null) {
      return;
    }
    this.bindSession(session);
    if (
      !accessTokenNeedsRefresh(session.tokens.accessToken, Date.now(), ACCESS_TOKEN_REFRESH_SKEW_MS)
    ) {
      return;
    }
    try {
      await this.refresher.run(signal);
    } catch (error: unknown) {
      signal?.throwIfAborted();
      if (isBackendSessionBoundaryError(error) || isPasswordChangeRequired(error)) {
        throw error;
      }
    }
  }

  private async performRefresh(signal: AbortSignal): Promise<void> {
    const outcome = await this.sessionVault.refreshIfCurrent(
      this.backendUrl,
      signal,
      (tokens) => this.rotateSession(tokens.refreshToken, signal),
      this.boundSessionId ?? undefined,
    );
    if (outcome === 'missing') {
      throw new BackendRequestError('Connect to ClawAI to continue.', 401, false);
    }
  }

  /**
   * Exchange the stored refresh token for a rotated pair.
   *
   * The rotated pair is returned even when the caller's signal aborted while
   * the response was in flight. The backend has already consumed the old token
   * by then, so throwing here would leave a dead credential in storage and make
   * the next refresh look like a replay attack — the vault decides whether the
   * replacement is still wanted.
   */
  private async rotateSession(refreshToken: string, signal: AbortSignal): Promise<TokenPair> {
    try {
      const response = await this.send('/auth/refresh', {
        auth: false,
        body: { refreshToken },
        method: 'POST',
        signal,
      });
      const result = await parseBackendResponse(response, refreshResultSchema);
      return result.tokens;
    } catch (error: unknown) {
      if (error instanceof BackendRequestError && error.status === 401) {
        if (this.boundSessionId !== null) {
          await this.sessionVault.clearIfSession(this.backendUrl, this.boundSessionId);
        }
        throw this.refresher.terminate();
      }
      throw error;
    }
  }

  private async send(
    path: string,
    options: {
      accept?: string;
      accessToken?: string;
      auth: boolean;
      method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
      body?: unknown;
      signal?: AbortSignal;
      timeoutMs?: number;
    },
  ): Promise<ResponseLease> {
    const headers: Record<string, string> = {
      Accept: options.accept ?? 'application/json',
      ...retentionRequestHeaders(options.method, path),
    };
    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    if (options.accessToken !== undefined) {
      headers.Authorization = `Bearer ${options.accessToken}`;
    } else if (options.auth) {
      const session = await this.sessionVault.loadBound(this.backendUrl);
      if (session === null) {
        throw new BackendRequestError('Connect to ClawAI to continue.', 401, false);
      }
      this.bindSession(session);
      headers.Authorization = `Bearer ${session.tokens.accessToken}`;
    }

    return fetchLease(this.fetcher, joinApiUrl(this.backendUrl, path), {
      method: options.method,
      headers,
      timeoutMs: options.timeoutMs ?? this.timeoutMs,
      ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
      ...(options.signal === undefined ? {} : { signal: options.signal }),
    });
  }
}
