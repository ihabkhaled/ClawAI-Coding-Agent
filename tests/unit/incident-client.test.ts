import { createHash } from 'node:crypto';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { IncidentClient } from '../../src/backend/incident-client';
import { zeroRetentionPosture } from '../../src/core/zero-retention-posture';
import { ZERO_RETENTION_OFF } from '../../src/core/zero-retention.constants';

const KEY_ID = 'k'.repeat(24);
const CHALLENGE = 'c'.repeat(43);
const signal = new AbortController().signal;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status });
}

function setup(...answers: Response[]) {
  const fetcher = vi.fn<typeof fetch>();
  for (const answer of answers) fetcher.mockResolvedValueOnce(answer);
  const integrationRequest = vi.fn();
  const currentAccessToken = vi.fn(async (): Promise<string | undefined> => 'session');
  const signed: string[] = [];
  const client = new IncidentClient(
    () => ({
      integrationRequest: integrationRequest as never,
      currentAccessToken,
      authorizationUrl: (path) => `https://claw.example/app${path}`,
    }),
    { fetcher, now: () => 1_766_484_000_999, nonce: () => 'n'.repeat(32) },
  );
  const signer = {
    installationId: '11111111-1111-4111-8111-111111111111',
    publicKey: 'p'.repeat(43),
    sign: (text: string) => {
      signed.push(text);
      return 's'.repeat(86);
    },
  };
  return { client, currentAccessToken, fetcher, integrationRequest, signed, signer };
}

function sentHeaders(fetcher: ReturnType<typeof setup>['fetcher'], call = 0): Headers {
  return new Headers(fetcher.mock.calls[call]?.[1]?.headers);
}

afterEach(() => {
  zeroRetentionPosture.set(ZERO_RETENTION_OFF);
});

describe('IncidentClient', () => {
  it('signs the exact text and bytes the server rebuilds', async () => {
    const { client, fetcher, signed, signer } = setup(json({ accepted: 1, duplicates: 0 }, 202));
    const body = '{"schema_version":1}';

    await client.send(signer, KEY_ID, body, signal);

    expect(signed).toEqual([
      [
        'clawai-incident-batch-v1',
        'POST',
        '/api/v1/incidents/events',
        createHash('sha256').update(body).digest('hex'),
        '1766484000',
        'n'.repeat(32),
        signer.installationId,
        KEY_ID,
      ].join('\n'),
    ]);
    expect(fetcher.mock.calls[0]?.[0]).toBe('https://claw.example/app/api/v1/incidents/events');
    expect(fetcher.mock.calls[0]?.[1]).toMatchObject({ method: 'POST', body, redirect: 'error' });
    const headers = sentHeaders(fetcher);
    expect(headers.get('x-claw-incident-key-id')).toBe(KEY_ID);
    expect(headers.get('x-claw-incident-timestamp')).toBe('1766484000');
    expect(headers.get('x-claw-incident-nonce')).toBe('n'.repeat(32));
    expect(headers.get('x-claw-incident-signature')).toBe('s'.repeat(86));
    expect(headers.get('content-type')).toBe('application/json');
  });

  it('registers by signing the challenge and never sends a private key', async () => {
    const { client, fetcher, signed, signer } = setup(
      json({ challenge: CHALLENGE, expiresAt: 'soon' }),
      json({ id: KEY_ID, status: 'ACTIVE' }, 201),
    );

    await expect(client.register(signer, signal)).resolves.toBe(KEY_ID);

    expect(signed).toEqual([
      ['clawai-incident-register-v1', CHALLENGE, signer.installationId, signer.publicKey].join(
        '\n',
      ),
    ]);
    expect(JSON.parse(String(fetcher.mock.calls[1]?.[1]?.body))).toEqual({
      challenge: CHALLENGE,
      installationId: signer.installationId,
      publicKey: signer.publicKey,
      signature: 's'.repeat(86),
    });
  });

  it('makes one attempt and never rotates the session on a refusal', async () => {
    const { client, currentAccessToken, fetcher, integrationRequest, signer } = setup(
      json({ message: 'Request could not be authenticated' }, 401),
    );

    await expect(client.send(signer, KEY_ID, '{}', signal)).rejects.toMatchObject({ status: 401 });

    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(currentAccessToken).toHaveBeenCalledTimes(1);
    expect(integrationRequest).not.toHaveBeenCalled();
  });

  it('sends nothing when signed out', async () => {
    const { client, currentAccessToken, fetcher, signer } = setup();
    currentAccessToken.mockResolvedValueOnce(undefined);

    await expect(client.send(signer, KEY_ID, '{}', signal)).rejects.toMatchObject({ status: 0 });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('sends nothing when zero data retention starts while the token loads', async () => {
    const { client, currentAccessToken, fetcher, signer } = setup();
    currentAccessToken.mockImplementationOnce(async () => {
      zeroRetentionPosture.set({ active: true, source: 'organization' });
      return 'session';
    });

    await expect(client.send(signer, KEY_ID, '{}', signal)).rejects.toMatchObject({ status: 0 });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('refuses a challenge or a key id that does not have its shape', async () => {
    const first = setup(json({ challenge: 'short' }));
    await expect(first.client.register(first.signer, signal)).rejects.toThrow();
    expect(first.signed).toEqual([]);

    const second = setup(json({ challenge: CHALLENGE }), json({ id: '../../admin' }));
    await expect(second.client.register(second.signer, signal)).rejects.toThrow();
  });

  it('reads every page of what was sent, up to a limit', async () => {
    const { client, integrationRequest } = setup();
    integrationRequest
      .mockResolvedValueOnce({ items: [{ eventId: 'a' }], nextCursor: 'a' })
      .mockResolvedValueOnce({ items: [{ eventId: 'b' }], nextCursor: null });

    await expect(client.mine()).resolves.toEqual({
      items: [{ eventId: 'a' }, { eventId: 'b' }],
      more: false,
    });
    expect(integrationRequest.mock.calls[1]?.[0]).toBe('/incidents/mine?limit=100&cursor=a');

    integrationRequest.mockReset().mockResolvedValue({ items: [], nextCursor: 'again' });
    await expect(client.mine()).resolves.toEqual({ items: [], more: true });
    expect(integrationRequest).toHaveBeenCalledTimes(10);
  });

  it('says how many reports were deleted', async () => {
    const { client, integrationRequest } = setup();
    integrationRequest.mockResolvedValueOnce({ deletedEvents: 7 });

    await expect(client.deleteMine()).resolves.toBe(7);
    expect(integrationRequest.mock.calls[0]?.[2]).toEqual({ method: 'DELETE' });
  });
});
