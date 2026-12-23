import type { PlatformEntry } from '../../src/core/platforms/platform-catalog.types';
import type { PlatformSecretStore } from '../../src/services/platform-connection-sign-in';

export const hostedPlatform: PlatformEntry = {
  id: 'hosted-demo',
  name: 'Hosted Demo',
  category: 'design',
  summary: 'A hosted demo.',
  publisher: 'vendor',
  transport: { kind: 'http', url: 'https://{site}.example.com/mcp' },
  signIn: { kind: 'oauth', needsClientId: false },
  inputs: [{ id: 'site', label: 'Site', placeholder: 'acme', pattern: '^[a-z]+$' }],
  docsUrl: 'https://example.com/hosted',
  checkedOn: '2026-12-23',
};

export const localPlatform: PlatformEntry = {
  id: 'local-demo',
  name: 'Local Demo',
  category: 'database',
  summary: 'A local demo.',
  publisher: 'community',
  transport: {
    kind: 'stdio',
    command: 'npx',
    args: ['-y', 'local-demo@1.2.3'],
    env: { DEMO_MODE: 'readonly' },
  },
  signIn: {
    kind: 'token',
    placement: { in: 'env', name: 'DEMO_TOKEN' },
    createUrl: 'https://example.com/tokens',
  },
  docsUrl: 'https://example.com/local',
  checkedOn: '2026-12-23',
};

export const ownAppPlatform: PlatformEntry = {
  ...hostedPlatform,
  id: 'own-app-demo',
  name: 'Own App Demo',
  transport: { kind: 'http', url: 'https://own.example.com/mcp' },
  signIn: { kind: 'oauth', needsClientId: true, clientSecret: 'optional' },
  inputs: [],
};

export const basicPlatform: PlatformEntry = {
  ...ownAppPlatform,
  id: 'basic-demo',
  name: 'Basic Demo',
  transport: { kind: 'http', url: 'https://basic.example.com/mcp' },
  signIn: { kind: 'token', placement: { in: 'basic' }, createUrl: 'https://example.com/tokens' },
};

export const platformFixtures: readonly PlatformEntry[] = [
  hostedPlatform,
  localPlatform,
  ownAppPlatform,
  basicPlatform,
];

/** SecretStorage in memory; every seeded key holds a harmless word. */
export function memorySecrets(keys: readonly string[]): PlatformSecretStore {
  const values = new Map(keys.map((key) => [key, 'saved']));
  return {
    keys: () => Promise.resolve([...values.keys()]),
    get: (key) => Promise.resolve(values.get(key)),
    store: (key, value) => {
      values.set(key, value);
      return Promise.resolve();
    },
    delete: (key) => {
      values.delete(key);
      return Promise.resolve();
    },
  };
}
