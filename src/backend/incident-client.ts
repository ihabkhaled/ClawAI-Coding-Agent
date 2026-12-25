import { createHash, randomBytes } from 'node:crypto';

import { z } from 'zod';

import { clawFetch } from '../core/client-version';
import { zeroRetentionPosture } from '../core/zero-retention-posture';

import { BackendRequestError } from './backend-errors';
import { fetchLease } from './backend-fetch';
import { parseBackendResponse } from './backend-response';
import {
  INCIDENT_API_PREFIX,
  INCIDENT_BATCH_DOMAIN,
  INCIDENT_CHALLENGE_PATH,
  INCIDENT_EVENTS_PATH,
  INCIDENT_KEYS_PATH,
  INCIDENT_KEY_ID_HEADER,
  INCIDENT_MAX_PAGES,
  INCIDENT_MINE_PATH,
  INCIDENT_NONCE_BYTES,
  INCIDENT_NONCE_HEADER,
  INCIDENT_PAGE_SIZE,
  INCIDENT_REGISTER_DOMAIN,
  INCIDENT_SIGNATURE_HEADER,
  INCIDENT_TIMEOUT_MS,
  INCIDENT_TIMESTAMP_HEADER,
} from './incident-client.constants';

import type {
  IncidentBackendPort,
  IncidentClientTuning,
  IncidentSigner,
  OwnIncidentEvent,
  OwnIncidentEvents,
} from './incident-client.types';

const challengeSchema = z.object({ challenge: z.string().regex(/^[A-Za-z0-9_-]{43}$/u) });
const registeredKeySchema = z.object({ id: z.string().regex(/^[a-z0-9]{20,64}$/u) });
const receiptSchema = z.object({
  accepted: z.number().int().nonnegative(),
  duplicates: z.number().int().nonnegative(),
});
const ownPageSchema = z.object({
  items: z.array(z.record(z.string(), z.unknown())).max(INCIDENT_PAGE_SIZE),
  nextCursor: z.string().max(200).nullable(),
});
const deletionSchema = z.object({ deletedEvents: z.number().int().nonnegative() });

interface BackgroundRequest {
  readonly method: 'GET' | 'POST' | 'DELETE';
  readonly path: string;
  readonly body?: string;
  readonly headers?: Readonly<Record<string, string>>;
  readonly signal: AbortSignal;
}

/**
 * The incident service, as an installation uses it.
 *
 * Background calls (registering, sending) make one attempt with the current
 * token. They never go through the shared request path, whose answer to a 401
 * is to rotate the session: a refused report must not touch the session a run is
 * using. What the user asks for by hand (viewing, deleting) uses the normal path.
 */
export class IncidentClient {
  private readonly fetcher: typeof fetch;
  private readonly now: () => number;
  private readonly nonce: () => string;

  constructor(
    private readonly backend: () => IncidentBackendPort,
    tuning: IncidentClientTuning = {},
  ) {
    this.fetcher = clawFetch(tuning.fetcher);
    this.now = tuning.now ?? Date.now;
    this.nonce = tuning.nonce ?? (() => randomBytes(INCIDENT_NONCE_BYTES).toString('base64url'));
  }

  /** Proves this machine holds the key, and returns the server's id for it. */
  async register(signer: IncidentSigner, signal: AbortSignal): Promise<string> {
    const { challenge } = await this.background(
      { method: 'GET', path: INCIDENT_CHALLENGE_PATH, signal },
      challengeSchema,
    );
    const { installationId, publicKey } = signer;
    const signature = signer.sign(
      [INCIDENT_REGISTER_DOMAIN, challenge, installationId, publicKey].join('\n'),
    );
    const body = JSON.stringify({ challenge, installationId, publicKey, signature });
    const registered = await this.background(
      { method: 'POST', path: INCIDENT_KEYS_PATH, body, signal },
      registeredKeySchema,
    );
    return registered.id;
  }

  /** Sends one batch. The signature covers the exact bytes of `body`. */
  async send(
    signer: IncidentSigner,
    keyId: string,
    body: string,
    signal: AbortSignal,
  ): Promise<void> {
    const timestamp = String(Math.floor(this.now() / 1_000));
    const nonce = this.nonce();
    const signature = signer.sign(
      [
        INCIDENT_BATCH_DOMAIN,
        'POST',
        `${INCIDENT_API_PREFIX}${INCIDENT_EVENTS_PATH}`,
        createHash('sha256').update(body, 'utf8').digest('hex'),
        timestamp,
        nonce,
        signer.installationId,
        keyId,
      ].join('\n'),
    );
    await this.background(
      {
        method: 'POST',
        path: INCIDENT_EVENTS_PATH,
        body,
        headers: {
          [INCIDENT_KEY_ID_HEADER]: keyId,
          [INCIDENT_TIMESTAMP_HEADER]: timestamp,
          [INCIDENT_NONCE_HEADER]: nonce,
          [INCIDENT_SIGNATURE_HEADER]: signature,
        },
        signal,
      },
      receiptSchema,
    );
  }

  async revoke(keyId: string, signal: AbortSignal): Promise<void> {
    await this.background(
      { method: 'DELETE', path: `${INCIDENT_KEYS_PATH}/${encodeURIComponent(keyId)}`, signal },
      z.unknown(),
    );
  }

  /** Everything the server still holds from this account, up to a bounded number of pages. */
  async mine(): Promise<OwnIncidentEvents> {
    const items: OwnIncidentEvent[] = [];
    let cursor: string | null = null;
    for (let page = 0; page < INCIDENT_MAX_PAGES; page += 1) {
      const query = new URLSearchParams({ limit: String(INCIDENT_PAGE_SIZE) });
      if (cursor !== null) query.set('cursor', cursor);
      const answer: z.infer<typeof ownPageSchema> = await this.backend().integrationRequest(
        `${INCIDENT_MINE_PATH}?${query.toString()}`,
        ownPageSchema,
      );
      items.push(...answer.items);
      cursor = answer.nextCursor;
      if (cursor === null) return { items, more: false };
    }
    return { items, more: true };
  }

  /**
   * Whether this server has the incident service at all. Only a clean answer to the
   * challenge counts: a server without it answers 404 or 502, and offering to send
   * reports to it would only queue them for retries that never succeed.
   */
  async available(signal: AbortSignal): Promise<boolean> {
    try {
      await this.background(
        { method: 'GET', path: INCIDENT_CHALLENGE_PATH, signal },
        challengeSchema,
      );
      return true;
    } catch {
      return false;
    }
  }

  /** Deletes what the server holds and returns how many reports that was. */
  async deleteMine(): Promise<number> {
    const answer = await this.backend().integrationRequest(INCIDENT_MINE_PATH, deletionSchema, {
      method: 'DELETE',
    });
    return answer.deletedEvents;
  }

  private async background<T>(request: BackgroundRequest, schema: z.ZodType<T>): Promise<T> {
    const backend = this.backend();
    const token = await backend.currentAccessToken();
    // Status 0 means "not now": the caller keeps its reports and tries later.
    if (token === undefined) throw new BackendRequestError('Not signed in.', 0, true);
    // Read last, right before the bytes would leave, because it can change while the token loads.
    if (request.method === 'POST' && zeroRetentionPosture.active()) {
      throw new BackendRequestError('Zero data retention is on.', 0, true);
    }
    const lease = await fetchLease(
      // A redirect could carry the report to another host, so it is an error.
      (url, init) => this.fetcher(url, { ...init, redirect: 'error' }),
      backend.authorizationUrl(`${INCIDENT_API_PREFIX}${request.path}`),
      {
        method: request.method,
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${token}`,
          ...(request.body === undefined ? {} : { 'Content-Type': 'application/json' }),
          ...request.headers,
        },
        timeoutMs: INCIDENT_TIMEOUT_MS,
        signal: request.signal,
        ...(request.body === undefined ? {} : { body: request.body }),
      },
    );
    return parseBackendResponse(lease, schema);
  }
}
