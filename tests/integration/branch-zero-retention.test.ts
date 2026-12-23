import { afterEach, describe, expect, it, vi } from 'vitest';

import { BackendClient } from '../../src/backend/backend-client';
import { branchThread, fetchThreadLineage } from '../../src/backend/thread-branch-client';
import { ZeroRetentionRefusedError } from '../../src/backend/zero-retention-guard';
import { SessionVault, type SecretStoragePort } from '../../src/core/session-vault';
import { zeroRetentionBlockedFeature } from '../../src/core/zero-retention';
import { zeroRetentionPosture } from '../../src/core/zero-retention-posture';
import { ZERO_RETENTION_OFF } from '../../src/core/zero-retention.constants';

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

const BACKEND = 'https://zdr.claw.example';

async function client(fetcher: typeof fetch): Promise<BackendClient> {
  const vault = new SessionVault(new MemorySecretStorage());
  await vault.save(BACKEND, {
    accessToken: 'access',
    refreshToken: 'refresh',
    expiresIn: 900,
    refreshExpiresIn: 2_592_000,
    tokenType: 'Bearer',
  });
  return new BackendClient({ backendUrl: BACKEND, fetcher, sessionVault: vault, timeoutMs: 1_000 });
}

describe('branching a conversation under zero data retention', () => {
  afterEach(() => {
    zeroRetentionPosture.set(ZERO_RETENTION_OFF);
  });

  it('is refused on this machine and nothing is sent', async () => {
    zeroRetentionPosture.set({ active: true, source: 'setting' });
    const fetcher = vi.fn<typeof fetch>();
    const backend = await client(fetcher);

    const refused = branchThread(backend.remoteRequest, 'thread-1', 'message-1');

    await expect(refused).rejects.toBeInstanceOf(ZeroRetentionRefusedError);
    await expect(refused).rejects.toMatchObject({ feature: 'branch', status: 403 });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('says why in plain words', async () => {
    zeroRetentionPosture.set({ active: true, source: 'organization' });
    const backend = await client(vi.fn<typeof fetch>());

    await expect(branchThread(backend.remoteRequest, 'thread-1', 'message-1')).rejects.toThrow(
      /Zero data retention is on, so a conversation is not branched/u,
    );
  });

  it('still branches when retention is normal', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ id: 'branch-1' }));
    const backend = await client(fetcher);

    await expect(
      branchThread(backend.remoteRequest, 'thread-1', 'message-1'),
    ).resolves.toMatchObject({ id: 'branch-1' });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('refuses only the copying route, never the read of the links', () => {
    expect(zeroRetentionBlockedFeature('POST', '/chat-threads/t-1/branch')).toBe('branch');
    expect(zeroRetentionBlockedFeature('GET', '/chat-threads/t-1/lineage')).toBeUndefined();
    expect(zeroRetentionBlockedFeature('POST', '/chat-threads/t-1/branches/x')).toBeUndefined();
    expect(typeof fetchThreadLineage).toBe('function');
  });
});
