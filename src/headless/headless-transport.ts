import { createHash, randomUUID } from 'node:crypto';

import { clawFetch } from '../core/client-version';
import { effortHeaders } from '../core/effort-header';
import {
  PRESENCE_HEARTBEAT_PATH,
  PRESENCE_REQUEST_TIMEOUT_MS,
} from '../core/presence-heartbeat.constants';
import { threadOriginForSource } from '../core/thread-source';
import { LEGACY_CLI_THREAD_ORIGIN } from '../core/thread-source.constants';

import { authorizeHeadless } from './headless-sign-in';
import { BOOTSTRAP_LOGOUT_TIMEOUT_MS, LOGOUT_PATH } from './headless-sign-in.constants';
import { withRetries } from './retry-policy';
import { readRuntimeEvents } from './runtime-event-stream';
import { RuntimeHttpError } from './runtime-http-error';
import {
  START_REPLAY_CONFLICT_MESSAGE,
  START_REPLAY_CONFLICT_PATTERN,
} from './runtime-start-conflict.constants';
import { sharedAdoption, sharedSignIn } from './shared-sessions';
import { TokenSession } from './token-session';

import type { ModelEffort } from '../core/model-effort';
import type { VisionImage } from '../sdk/vision-tool.types';
import type { HeadlessStreamEvent } from './headless-session.types';
import type {
  HeadlessConnectorModel,
  HeadlessCredentials,
  HeadlessRunRequest,
} from './headless-transport.types';
import type { RetryContext } from './retry-policy.types';
import type { SessionTokens } from './token-session.types';

export function sha256(text: string): string {
  return `sha256:${createHash('sha256').update(text).digest('hex')}`;
}

/**
 * The backend's canonical JSON, used for the one hash it verifies.
 *
 * Keys are sorted, and an empty array is written as an empty object. The second
 * rule reads as a bug and is not: runtime events pass through a state machine
 * whose JSON decoder cannot tell an empty array from an empty object, so both
 * sides agree to call it an object rather than disagree about a hash.
 *
 * Only the tool-result receipt uses this. The tool catalog and the manifest are
 * hashed with a plain serialization, and using the wrong one of the two is a
 * server error with no detail attached, which is why both are named here.
 */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value === 'boolean' || typeof value === 'number') {
    return JSON.stringify(value);
  }
  if (typeof value === 'string') return JSON.stringify(value);
  if (Array.isArray(value)) {
    return value.length === 0 ? '{}' : `[${value.map((entry) => canonicalJson(entry)).join(',')}]`;
  }
  if (typeof value === 'object') {
    return `{${Object.entries(value)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, entry]) => `${JSON.stringify(key)}:${canonicalJson(entry)}`)
      .join(',')}}`;
  }
  throw new Error('Headless payload is not JSON compatible');
}

export class HeadlessTransport {
  /** Holds the run's tokens once there is something to renew; every call asks it for the live one. */
  private session: TokenSession | undefined;

  /**
   * `retry` makes every call survive a runtime that is briefly away — a deploy,
   * a restart, a store blip — by waiting and asking again; see `withRetries`.
   * A retried call sends the same body, so the idempotency key inside it is the
   * same and the runtime recognises the repeat instead of doing the work twice.
   */
  constructor(
    private readonly baseUrl: string,
    private readonly retry: RetryContext = {},
    private readonly effort?: ModelEffort,
  ) {}

  /**
   * Signs in without a browser (see `authorizeHeadless`), once per credential:
   * every transport of this process given the same object shares the session.
   */
  async signIn(credentials: HeadlessCredentials): Promise<string> {
    const session = await sharedSignIn(credentials, this.baseUrl, async () =>
      this.sessionFor(
        await authorizeHeadless(
          {
            // No session yet: each step carries exactly the token it names.
            post: <T>(path: string, body: unknown, token?: string): Promise<T> =>
              this.send<T>(path, {}, JSON.stringify(body), token),
            endSession: (token) => this.endSession(token),
          },
          credentials,
        ),
      ),
    );
    this.session = session;
    return session.fresh();
  }

  /** Ends the bootstrap session; best effort, tried once, and never a reason to fail. */
  private async endSession(token: string): Promise<void> {
    try {
      await clawFetch()(this.baseUrl + LOGOUT_PATH, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(BOOTSTRAP_LOGOUT_TIMEOUT_MS),
      });
    } catch {
      // The short-lived bootstrap session expires by itself.
    }
  }

  /** Marks the person online (`204`): one attempt, no body, so nothing of the run travels. */
  async heartbeat(token: string, signal: AbortSignal): Promise<void> {
    const bearer = (await this.bearer(token)) ?? token;
    const response = await clawFetch()(this.baseUrl + PRESENCE_HEARTBEAT_PATH, {
      method: 'POST',
      headers: { Authorization: `Bearer ${bearer}` },
      signal: AbortSignal.any([signal, AbortSignal.timeout(PRESENCE_REQUEST_TIMEOUT_MS)]),
    });
    const text = await response.text();
    if (!response.ok) {
      throw RuntimeHttpError.fromResponse(PRESENCE_HEARTBEAT_PATH, response, text);
    }
  }

  /**
   * Keeps these tokens fresh for the rest of the run.
   *
   * Without a refresh token there is nothing to renew with, and a token is used
   * as given. With one, the access token is rotated shortly before it expires,
   * and the token a caller passes to any method below is only a placeholder.
   */
  adoptSession(tokens: SessionTokens): void {
    this.session = new TokenSession({ baseUrl: this.baseUrl, tokens, retry: this.retry });
  }

  /** Like `adoptSession`, but one session per `credential`, so its refresh token is used once. */
  adoptSharedSession(credential: object, tokens: SessionTokens): void {
    this.session = sharedAdoption(credential, this.baseUrl, () => this.sessionFor(tokens));
  }

  /** Renews after the backend rejected `rejected`; nothing happens without a session. */
  async renewSession(rejected: string): Promise<void> {
    await this.session?.renewAfterRejection(rejected);
  }

  /**
   * A session that outlives the run that opened it: it must not stop renewing
   * because that run was cancelled, nor report its retries into it.
   */
  private sessionFor(tokens: SessionTokens): TokenSession {
    const retry: RetryContext = { ...this.retry, signal: undefined, onRetry: undefined };
    return new TokenSession({ baseUrl: this.baseUrl, tokens, retry });
  }

  /** The access token as it is now, or undefined before any session was adopted. */
  currentToken(): string | undefined {
    return this.session?.current();
  }

  async createThread(token: string, title: string): Promise<string> {
    // The CLI's own origin, which the backend lists in the shared agent history
    // so a CLI run is resumable from VS Code, labelled as a CLI thread (F094).
    // Omitted, the backend files it as WEB.
    try {
      return await this.postThread(token, title, threadOriginForSource('cli'));
    } catch (error) {
      // A backend older than CODING_AGENT_CLI rejects it as an unknown origin.
      // The shared agent origin keeps the run in the same history there.
      if (error instanceof RuntimeHttpError && error.status === 400) {
        return this.postThread(token, title, LEGACY_CLI_THREAD_ORIGIN);
      }
      throw error;
    }
  }

  private async postThread(token: string, title: string, origin: string): Promise<string> {
    const thread = await this.json<{ id?: string; data?: { id: string } }>('/chat-threads', {
      body: { title, routingMode: 'MANUAL_MODEL', origin },
      token,
    });
    const id = thread.id ?? thread.data?.id;
    if (id === undefined) throw new Error('Thread creation returned no identifier');
    return id;
  }

  /**
   * Turns the account's stored personal memories off (or on) for one thread.
   *
   * The create-thread request cannot carry this, so it is a separate update.
   * Throws `RuntimeHttpError` on a refusal; the caller decides whether that
   * matters. Transient failures are retried like every other call.
   */
  async setThreadMemory(token: string, threadId: string, useMemory: boolean): Promise<void> {
    await this.json(`/chat-threads/${encodeURIComponent(threadId)}`, {
      method: 'PATCH',
      body: { useMemory },
      token,
    });
  }

  /** The connector models the account may use (`GET /connectors/available-models`). */
  async connectorModels(token: string): Promise<readonly HeadlessConnectorModel[]> {
    const body = await this.json<unknown>('/connectors/available-models', { method: 'GET', token });
    return connectorModelsFrom(body);
  }

  /** A signed-in GET: the account reads `--usage` prints. */
  accountRead(token: string, path: string): Promise<unknown> {
    return this.json<unknown>(path, { method: 'GET', token });
  }

  /** Uploads one image through the ordinary file API and returns its id (`POST /files/upload`). */
  async uploadImage(token: string, image: VisionImage): Promise<string> {
    const file = await this.json<{ id?: string }>('/files/upload', {
      body: {
        content: image.bytes.toString('base64'),
        filename: image.filename,
        mimeType: image.mimeType,
        sizeBytes: image.bytes.length,
      },
      token,
    });
    if (file.id === undefined) throw new Error('The image upload returned no file id');
    return file.id;
  }

  /** The file ids stored on the run's prompt message (`metadata.fileIds`), or undefined when it cannot be found. */
  async attachedFileIds(
    token: string,
    run: { threadId: string; runId: string },
  ): Promise<readonly string[] | undefined> {
    const listing = await this.json<{ data?: readonly Record<string, unknown>[] }>(
      `/chat-messages/thread/${encodeURIComponent(run.threadId)}`,
      { method: 'GET', token },
    );
    const prompt = (listing.data ?? []).find(
      (message) =>
        message.role === 'USER' &&
        (message.metadata as { runtimeV2?: { runId?: string } } | undefined)?.runtimeV2?.runId ===
          run.runId,
    );
    if (prompt === undefined) return undefined;
    const ids = (prompt.metadata as { fileIds?: unknown }).fileIds;
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : [];
  }

  async startRun(
    token: string,
    request: HeadlessRunRequest,
  ): Promise<{ runId: string; generation: string }> {
    try {
      return await this.json<{ runId: string; generation: string }>('/chat-messages/runtime/runs', {
        body: request,
        token,
      });
    } catch (error: unknown) {
      throw explainedStartConflict(error);
    }
  }

  submitResult(
    token: string,
    run: { runId: string; generation: string; threadId: string },
    epochs: unknown,
    result: unknown,
  ): Promise<unknown> {
    const query = new URLSearchParams({ threadId: run.threadId });
    return this.json(
      `/chat-messages/runtime/runs/${encodeURIComponent(run.runId)}/results?${query.toString()}`,
      {
        body: {
          generation: run.generation,
          idempotencyKey: `idem.${randomUUID()}`,
          epochs,
          result,
        },
        token,
      },
    );
  }

  /**
   * Supplies full definitions for tools this run declared deferred at start. The backend
   * accepts one only when it hashes to the commitment its stub carried, so a definition
   * that was not declared cannot be added; the catalog hash admitted at start never changes.
   */
  loadTools(
    token: string,
    run: { runId: string; generation: string; threadId: string },
    definitions: readonly unknown[],
    signal?: AbortSignal,
  ): Promise<{ catalogVersion: number; loaded: readonly { name: string; version: string }[] }> {
    const query = new URLSearchParams({ threadId: run.threadId });
    return this.json(
      `/chat-messages/runtime/runs/${encodeURIComponent(run.runId)}/tools?${query.toString()}`,
      { body: { generation: run.generation, definitions }, token, signal },
    );
  }

  /** The run's events, reconnecting from the last one seen; see `readRuntimeEvents`. */
  events(
    token: string,
    run: { runId: string; generation: string; threadId: string },
    signal?: AbortSignal,
  ): AsyncGenerator<HeadlessStreamEvent> {
    return readRuntimeEvents({
      baseUrl: this.baseUrl,
      token,
      run,
      signal,
      auth: this.session?.canRefresh() === true ? this.session.streamAuth() : undefined,
      retry: { ...this.retry, signal: signal ?? this.retry.signal },
    });
  }

  private async json<T>(
    path: string,
    options: {
      body?: unknown;
      token?: string;
      method?: 'POST' | 'PATCH' | 'GET';
      signal?: AbortSignal | undefined;
    },
  ): Promise<T> {
    // Serialized once, outside the retry, so every attempt sends identical bytes.
    const payload = options.body === undefined ? undefined : JSON.stringify(options.body);
    let token = await this.bearer(options.token);
    try {
      return await this.send<T>(path, options, payload, token);
    } catch (error) {
      const session = this.session;
      if (
        session === undefined ||
        token === undefined ||
        !(error instanceof RuntimeHttpError) ||
        error.status !== 401
      ) {
        throw error;
      }
      // The access token died between the check and the call: renew once and send the same bytes.
      token = await session.renewAfterRejection(token);
      return this.send<T>(path, options, payload, token);
    }
  }

  /** The live token when a session is held, else the caller's own. */
  private async bearer(given: string | undefined): Promise<string | undefined> {
    if (given === undefined || this.session === undefined) return given;
    return this.session.fresh();
  }

  private send<T>(
    path: string,
    options: { method?: 'POST' | 'PATCH' | 'GET'; signal?: AbortSignal | undefined },
    payload: string | undefined,
    token: string | undefined,
  ): Promise<T> {
    const callSignal =
      options.signal === undefined || this.retry.signal === undefined
        ? (options.signal ?? this.retry.signal)
        : AbortSignal.any([options.signal, this.retry.signal]);
    return withRetries(this.retry, async () => {
      const response = await clawFetch()(this.baseUrl + path, {
        method: options.method ?? 'POST',
        headers: {
          ...(payload === undefined ? {} : { 'Content-Type': 'application/json' }),
          ...(token === undefined ? {} : { Authorization: `Bearer ${token}` }),
          ...effortHeaders(path, this.effort),
        },
        ...(payload === undefined ? {} : { body: payload }),
        ...(callSignal === undefined ? {} : { signal: callSignal }),
      });
      const text = await response.text();
      if (!response.ok) throw RuntimeHttpError.fromResponse(path, response, text);
      return (text.length === 0 ? {} : JSON.parse(text)) as T;
    });
  }
}

/**
 * A start is retried through an outage with the same idempotency key, which a
 * current server answers with the first run. An older one refuses the repeat
 * (409), and the bare refusal would not say that a run may already exist.
 */
function explainedStartConflict(error: unknown): unknown {
  if (!(error instanceof RuntimeHttpError) || error.status !== 409) return error;
  if (!START_REPLAY_CONFLICT_PATTERN.test(error.detail)) return error;
  return new RuntimeHttpError(
    error.path,
    409,
    START_REPLAY_CONFLICT_MESSAGE,
    undefined,
    error.code,
  );
}

/** The models in a `/connectors/available-models` body; anything that is not a model entry is skipped. */
function connectorModelsFrom(body: unknown): readonly HeadlessConnectorModel[] {
  if (!Array.isArray(body)) return [];
  return body.flatMap((entry: unknown): HeadlessConnectorModel[] => {
    if (typeof entry !== 'object' || entry === null) return [];
    const { provider, modelKey, displayName, supportsTools } = entry as Record<string, unknown>;
    if (typeof provider !== 'string' || typeof modelKey !== 'string') return [];
    return [
      {
        provider,
        modelKey,
        displayName: typeof displayName === 'string' ? displayName : modelKey,
        supportsTools: supportsTools === true,
      },
    ];
  });
}
