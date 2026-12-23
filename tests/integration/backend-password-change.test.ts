import { describe, expect, it, vi } from 'vitest';

import { BackendClient, BackendSessionExpiredError } from '../../src/backend/backend-client';
import { isPasswordChangeRequired } from '../../src/core/password-change';
import { SessionVault, type SecretStoragePort } from '../../src/core/session-vault';

const BACKEND_URL = 'https://client.claw.example';

class MemorySecretStorage implements SecretStoragePort {
  private readonly values = new Map<string, string>();

  get(key: string): Thenable<string | undefined> {
    return Promise.resolve(this.values.get(key));
  }

  store(key: string, value: string): Thenable<void> {
    this.values.set(key, value);
    return Promise.resolve();
  }

  delete(key: string): Thenable<void> {
    this.values.delete(key);
    return Promise.resolve();
  }
}

const tokens = {
  accessToken: 'old-access',
  refreshToken: 'old-refresh',
  expiresIn: 900,
  refreshExpiresIn: 2_592_000,
  tokenType: 'Bearer' as const,
};

const rotated = { ...tokens, accessToken: 'new-access', refreshToken: 'new-refresh' };

const refusal = (): Response =>
  new Response(
    JSON.stringify({ message: 'Change it first', errorCode: 'PASSWORD_CHANGE_REQUIRED' }),
    { status: 403 },
  );

async function signedIn(fetcher: typeof fetch) {
  const vault = new SessionVault(new MemorySecretStorage());
  await vault.save(BACKEND_URL, tokens);
  const client = new BackendClient({
    backendUrl: BACKEND_URL,
    fetcher,
    sessionVault: vault,
    timeoutMs: 1_000,
  });
  return { client, vault };
}

describe('an account that must change its password', () => {
  it('is refused once: no refresh, no retry and no sign-out', async () => {
    const fetcher = vi.fn<typeof fetch>(() => Promise.resolve(refusal()));
    const { client, vault } = await signedIn(fetcher);

    const error: unknown = await client.getUsage().catch((thrown: unknown) => thrown);

    expect(isPasswordChangeRequired(error)).toBe(true);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect((await vault.load(BACKEND_URL))?.accessToken).toBe('old-access');
  });

  it('is recognised when the refresh itself is refused, and the session is kept', async () => {
    const fetcher = vi.fn<typeof fetch>(() => Promise.resolve(refusal()));
    const { client, vault } = await signedIn(fetcher);

    const error: unknown = await client.renewSession().catch((thrown: unknown) => thrown);

    expect(isPasswordChangeRequired(error)).toBe(true);
    expect((await vault.load(BACKEND_URL))?.refreshToken).toBe('old-refresh');
  });

  it('is recognised when an event stream is refused', async () => {
    const { client } = await signedIn(vi.fn<typeof fetch>(() => Promise.resolve(refusal())));

    const error: unknown = await client.openStream('thread-1').catch((thrown: unknown) => thrown);

    expect(isPasswordChangeRequired(error)).toBe(true);
  });

  it('gets a new token on demand after the change, though the old one had not expired', async () => {
    const fetcher = vi.fn<typeof fetch>(() => Promise.resolve(Response.json({ tokens: rotated })));
    const { client, vault } = await signedIn(fetcher);

    await client.renewSession();

    expect(fetcher).toHaveBeenCalledTimes(1);
    expect((await vault.load(BACKEND_URL))?.accessToken).toBe('new-access');
  });

  it('must sign in again when the change closed this session', async () => {
    const { client } = await signedIn(
      vi.fn<typeof fetch>(() => Promise.resolve(new Response('{}', { status: 401 }))),
    );

    await expect(client.renewSession()).rejects.toBeInstanceOf(BackendSessionExpiredError);
  });
});
