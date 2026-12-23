import { createPublicKey, verify } from 'node:crypto';

import { describe, expect, it, vi } from 'vitest';

import {
  createInstallationKey,
  installationScope,
  InstallationKeyStore,
  signWithInstallationKey,
} from '../../src/infrastructure/installation-key';

function secrets() {
  const values = new Map<string, string>();
  return {
    values,
    get: vi.fn(async (key: string) => values.get(key)),
    store: vi.fn(async (key: string, value: string) => {
      values.set(key, value);
    }),
    delete: vi.fn(async (key: string) => {
      values.delete(key);
    }),
  };
}

function verified(publicKey: string, text: string, signature: string): boolean {
  const key = createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: publicKey }, format: 'jwk' });
  return verify(null, Buffer.from(text, 'utf8'), key, Buffer.from(signature, 'base64url'));
}

describe('installation key', () => {
  it('signs so that only its own public half verifies the exact text', () => {
    const key = createInstallationKey();
    const other = createInstallationKey();
    const signature = signWithInstallationKey(key, 'one\ntwo');

    expect(key.publicKey).toMatch(/^[A-Za-z0-9_-]{43}$/u);
    expect(signature).toMatch(/^[A-Za-z0-9_-]{86}$/u);
    expect(verified(key.publicKey, 'one\ntwo', signature)).toBe(true);
    expect(verified(key.publicKey, 'one\ntwo ', signature)).toBe(false);
    expect(verified(other.publicKey, 'one\ntwo', signature)).toBe(false);
    expect(other.installationId).not.toBe(key.installationId);
  });

  it('names an account scope without revealing it', () => {
    const scope = installationScope('https://claw.example', 'user-1');
    expect(scope).toMatch(/^[0-9a-f]{32}$/u);
    expect(scope).not.toBe(installationScope('https://claw.example', 'user-2'));
    expect(scope).not.toBe(installationScope('https://other.example', 'user-1'));
  });

  it('keeps one key per scope and forgets it', async () => {
    const port = secrets();
    const store = new InstallationKeyStore(port);
    const first = await store.loadOrCreate('a');

    expect(await store.loadOrCreate('a')).toEqual(first);
    expect(await store.loadOrCreate('b')).not.toEqual(first);

    await store.save('a', { ...first, keyId: 'k'.repeat(24) });
    expect((await store.load('a'))?.keyId).toBe('k'.repeat(24));

    await store.forget('a');
    expect(await store.load('a')).toBeUndefined();
  });

  it('replaces a damaged entry instead of trusting it', async () => {
    const port = secrets();
    const store = new InstallationKeyStore(port);
    await store.loadOrCreate('a');
    const name = [...port.values.keys()][0] ?? '';

    for (const damaged of ['not json', '{}', '{"installationId":"x"}']) {
      port.values.set(name, damaged);
      expect(await store.load('a')).toBeUndefined();
    }
    expect((await store.loadOrCreate('a')).publicKey).toHaveLength(43);
  });
});
