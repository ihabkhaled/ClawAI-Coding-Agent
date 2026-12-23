import { createHash, createPrivateKey, generateKeyPairSync, randomUUID, sign } from 'node:crypto';

import { z } from 'zod';

import type { InstallationKey, InstallationKeySecretPort } from './installation-key.types';

const SECRET_NAME_PREFIX = 'clawAI.installationKey.v1.';

const installationKeySchema = z
  .object({
    installationId: z.uuid(),
    publicKey: z.string().regex(/^[A-Za-z0-9_-]{43}$/u),
    privateKey: z.string().regex(/^[A-Za-z0-9_-]{32,256}$/u),
    keyId: z
      .string()
      .regex(/^[a-z0-9]{20,64}$/u)
      .optional(),
  })
  .strict();

/** Names one account on one backend without saying which: a key is never shared between accounts. */
export function installationScope(backendOrigin: string, accountId: string): string {
  return createHash('sha256').update(`${backendOrigin}\n${accountId}`).digest('hex').slice(0, 32);
}

export function createInstallationKey(): InstallationKey {
  const pair = generateKeyPairSync('ed25519');
  const publicKey = pair.publicKey.export({ format: 'jwk' }).x;
  if (publicKey === undefined) throw new Error('The installation key has no public half');
  return {
    installationId: randomUUID(),
    publicKey,
    privateKey: pair.privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64url'),
  };
}

/** An Ed25519 signature over the UTF-8 text, base64url. */
export function signWithInstallationKey(key: InstallationKey, text: string): string {
  const privateKey = createPrivateKey({
    key: Buffer.from(key.privateKey, 'base64url'),
    format: 'der',
    type: 'pkcs8',
  });
  return sign(null, Buffer.from(text, 'utf8'), privateKey).toString('base64url');
}

/** The keys of this machine, in the operating system's keychain through SecretStorage. */
export class InstallationKeyStore {
  constructor(private readonly secrets: InstallationKeySecretPort) {}

  async load(scope: string): Promise<InstallationKey | undefined> {
    const stored = await this.secrets.get(`${SECRET_NAME_PREFIX}${scope}`);
    if (stored === undefined) return undefined;
    try {
      const parsed = installationKeySchema.safeParse(JSON.parse(stored));
      return parsed.success ? parsed.data : undefined;
    } catch {
      return undefined;
    }
  }

  /** The stored key, or a new one. Read back after storing, so two windows settle on one. */
  async loadOrCreate(scope: string): Promise<InstallationKey> {
    const existing = await this.load(scope);
    if (existing !== undefined) return existing;
    const created = createInstallationKey();
    await this.save(scope, created);
    return (await this.load(scope)) ?? created;
  }

  async save(scope: string, key: InstallationKey): Promise<void> {
    await this.secrets.store(`${SECRET_NAME_PREFIX}${scope}`, JSON.stringify(key));
  }

  async forget(scope: string): Promise<void> {
    await this.secrets.delete(`${SECRET_NAME_PREFIX}${scope}`);
  }
}
