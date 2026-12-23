import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

const setting = vi.hoisted(() => ({
  inspected: undefined as
    undefined | { defaultValue?: unknown; globalValue?: unknown; workspaceValue?: unknown },
}));

vi.mock('vscode', () => ({
  workspace: { getConfiguration: () => ({ inspect: () => setting.inspected }) },
}));

import { DEFAULT_CONTEXT_EXCLUDES } from '../../src/core/context-defaults.constants';
import {
  isSafeRelativeWorkspacePath,
  isSafeToolDirectoryPath,
  isSafeToolWorkspacePath,
} from '../../src/core/workspace-path-policy';
import { editorPrivateGuard } from '../../src/infrastructure/vscode-private-files';
import { workspacePrivateGuard } from '../../src/sdk/private-files-workspace';

import type * as vscode from 'vscode';

const root = mkdtempSync(join(tmpdir(), 'claw-shipped-'));
mkdirSync(join(root, '.clawai'), { recursive: true });
afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

const folder = { scheme: 'file', fsPath: root } as unknown as vscode.Uri;

/** Real names from real repositories, both kinds. */
const ORDINARY_SOURCE = [
  'src/core/staged-secret-scan.ts',
  'src/core/staged-secret-scan.constants.ts',
  'tests/unit/staged-secret-scan.test.ts',
  'src/services/credential-store.ts',
  'src/auth/credentials.ts',
  'src/core/secret.ts',
  'docs/secrets-guide.md',
  'docs/wiki/features/secret-scanner.md',
  'rules/21-security-and-secrets.md',
  'README.md',
  '.env.example',
  'apps/web/.env.sample',
  'apps/web/.env.template',
];

const SECRET_STORES = [
  '.env',
  '.env.local',
  '.env.production',
  'apps/web/.env',
  '.envrc',
  '.npmrc',
  'packages/a/.npmrc',
  '.netrc',
  '.pypirc',
  'credentials.json',
  'config/credentials.yaml',
  'config/secrets.yml',
  'config/secret.json',
  '.aws/credentials',
  'certs/server.key',
  'certs/server.pem',
  'certs/ca.crt',
  'keys/release.p12',
  'keys/release.jks',
  '.ssh/id_rsa',
  'id_ed25519',
  'service-account-prod.json',
  'client_secret_123.json',
];

function shippedDefault(): void {
  setting.inspected = { defaultValue: [...DEFAULT_CONTEXT_EXCLUDES] };
}

describe('the file tools under the shipped clawAI.exclude', () => {
  beforeEach(shippedDefault);

  it.each(ORDINARY_SOURCE)('can open and change %s', (path) => {
    const guard = editorPrivateGuard(folder, 'tool');
    expect(guard.exclusionOf(path)).toBeUndefined();
    expect(() => {
      guard.assertAllowed(path);
    }).not.toThrow();
    expect(isSafeToolWorkspacePath(path), 'the path rule').toBe(true);
  });

  it.each(SECRET_STORES)('still refuses %s', (path) => {
    const guard = editorPrivateGuard(folder, 'tool');
    const refusedByList = guard.exclusionOf(path) !== undefined;
    const refusedByName = !isSafeToolWorkspacePath(path);
    expect(refusedByList || refusedByName, path).toBe(true);
  });

  it.each(SECRET_STORES.filter((path) => !/(?:^|\/)(?:secrets?|credentials?)\./u.test(path)))(
    'the list alone refuses %s, without the name rule',
    (path) => {
      expect(editorPrivateGuard(folder, 'tool').exclusionOf(path)).toBeDefined();
    },
  );

  it('names the setting when it refuses a store', () => {
    expect(editorPrivateGuard(folder, 'tool').exclusionOf('.npmrc')).toContain('clawAI.exclude');
  });

  it('keeps the size-only entries out of the way, as before', () => {
    expect(
      editorPrivateGuard(folder, 'tool').exclusionOf('node_modules/x/index.js'),
    ).toBeUndefined();
    expect(editorPrivateGuard(folder, 'tool').exclusionOf('dist/main.js')).toBeUndefined();
  });

  it('lists a folder of source files with secret in their name', () => {
    expect(isSafeToolDirectoryPath('src/core')).toBe(true);
    expect(isSafeToolDirectoryPath('')).toBe(true);
    expect(isSafeToolDirectoryPath('config/secrets')).toBe(false);
    expect(isSafeToolDirectoryPath('../secrets')).toBe(false);
  });
});

describe('context the agent gathers on its own', () => {
  beforeEach(shippedDefault);

  it.each([
    'src/core/staged-secret-scan.ts',
    'src/services/credential-store.ts',
    'docs/secrets-guide.md',
    '.env.example',
  ])('keeps refusing %s, as today', (path) => {
    expect(editorPrivateGuard(folder).exclusionOf(path)).toBeDefined();
    expect(editorPrivateGuard(folder, 'context').exclusionOf(path)).toBeDefined();
  });

  it('keeps the strict name rule for everything that is not a file tool', () => {
    expect(isSafeRelativeWorkspacePath('src/core/staged-secret-scan.ts')).toBe(false);
    expect(isSafeRelativeWorkspacePath('.env.example')).toBe(false);
  });
});

describe('a list the user wrote', () => {
  it('refuses a source file the user named, as written', () => {
    setting.inspected = {
      defaultValue: [...DEFAULT_CONTEXT_EXCLUDES],
      globalValue: ['**/*secret*'],
    };
    const guard = editorPrivateGuard(folder, 'tool');
    expect(guard.exclusionOf('src/core/staged-secret-scan.ts')).toContain('clawAI.exclude');
    expect(guard.exclusionOf('src/services/credential-store.ts')).toBeUndefined();
  });

  it('takes the user own copy of the shipped list whole, wide names included', () => {
    setting.inspected = {
      defaultValue: [...DEFAULT_CONTEXT_EXCLUDES],
      globalValue: [...DEFAULT_CONTEXT_EXCLUDES],
    };
    const guard = editorPrivateGuard(folder, 'tool');
    expect(guard.exclusionOf('src/core/staged-secret-scan.ts')).toBeDefined();
    expect(guard.exclusionOf('src/services/credential-store.ts')).toBeDefined();
  });

  it('adds no secret-store rules to a list the user wrote', () => {
    setting.inspected = {
      defaultValue: [...DEFAULT_CONTEXT_EXCLUDES],
      globalValue: ['private/**'],
    };
    const guard = editorPrivateGuard(folder, 'tool');
    expect(guard.exclusionOf('private/a.txt')).toBeDefined();
    expect(guard.exclusionOf('config/server.key')).toBeUndefined();
  });

  it('refuses what a repository adds, on top of the shipped default', () => {
    setting.inspected = {
      defaultValue: [...DEFAULT_CONTEXT_EXCLUDES],
      workspaceValue: ['internal/**'],
    };
    const guard = editorPrivateGuard(folder, 'tool');
    expect(guard.exclusionOf('internal/plan.md')).toBeDefined();
    expect(guard.exclusionOf('src/core/staged-secret-scan.ts')).toBeUndefined();
    expect(guard.exclusionOf('.npmrc')).toBeDefined();
  });

  it('still honours an ignore file, whatever the setting', () => {
    shippedDefault();
    writeFileSync(join(root, '.clawai', 'ignore'), 'src/core/staged-secret-scan.ts\nvault/\n');
    try {
      const guard = editorPrivateGuard(folder, 'tool');
      expect(guard.exclusionOf('src/core/staged-secret-scan.ts')).toBe('.clawai/ignore');
      expect(guard.exclusionOf('vault/notes.md')).toBe('.clawai/ignore');
      expect(guard.exclusionOf('src/core/redaction.ts')).toBeUndefined();
    } finally {
      rmSync(join(root, '.clawai', 'ignore'), { force: true });
    }
  });
});

describe('the SDK guard', () => {
  it('refuses what the user listed and nothing else', () => {
    const guard = workspacePrivateGuard(root, ['**/*secret*']);
    expect(guard.exclusionOf('src/core/staged-secret-scan.ts')).toBeDefined();
    expect(guard.exclusionOf('src/core/redaction.ts')).toBeUndefined();
  });
});
