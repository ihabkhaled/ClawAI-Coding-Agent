import { describe, expect, it } from 'vitest';

import { DOCUMENT_PLATFORMS } from '../../src/core/platforms/catalog/documents-platforms';
import { buildPlatformServer } from '../../src/core/platforms/platform-server';

import type { PlatformEntry } from '../../src/core/platforms/platform-catalog.types';

const CLIENT_ID = 'example-client-id';

function platform(id: string): PlatformEntry {
  const entry = DOCUMENT_PLATFORMS.find((candidate) => candidate.id === id);
  if (entry === undefined) throw new Error(`No such platform: ${id}`);
  return entry;
}

function address(entry: PlatformEntry): string {
  return entry.transport.kind === 'http' ? entry.transport.url : '';
}

function needsClientId(entry: PlatformEntry): boolean {
  return entry.signIn.kind === 'oauth' && entry.signIn.needsClientId;
}

describe('documents and communication platforms', () => {
  it('has the four platforms the owner asked for, each with its own server', () => {
    const named = ['gmail', 'google-drive', 'google-docs', 'google-sheets'].map(platform);
    expect(new Set(named.map(address)).size).toBe(4);
  });

  it('has unique ids, and a summary short enough for the picker', () => {
    const ids = DOCUMENT_PLATFORMS.map((entry) => entry.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const entry of DOCUMENT_PLATFORMS) {
      expect(entry.id).toMatch(/^[a-z0-9][a-z0-9-]*$/u);
      expect(entry.summary.length).toBeLessThanOrEqual(120);
      expect(entry.checkedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/u);
      expect(new URL(entry.docsUrl).protocol).toBe('https:');
    }
  });

  it.each(DOCUMENT_PLATFORMS.map((entry) => [entry.id, entry] as const))(
    '%s becomes a server setting the registry accepts',
    (_id, entry) => {
      const options = needsClientId(entry) ? { clientId: CLIENT_ID } : {};
      expect(buildPlatformServer(entry, {}, options).ok).toBe(true);
    },
  );

  it('refuses Google and Microsoft without the client the user must bring', () => {
    for (const id of ['gmail', 'google-drive', 'microsoft-365']) {
      const result = buildPlatformServer(platform(id), {});
      expect(result).toEqual({ ok: false, problem: 'client-id' });
    }
  });

  it('sends Google sign-ins only to Google, and says a client is needed', () => {
    const google = DOCUMENT_PLATFORMS.filter((entry) => /^(?:gmail|google-)/u.test(entry.id));
    expect(google).toHaveLength(9);
    for (const entry of google) {
      expect(new URL(address(entry)).hostname).toMatch(/^[a-z]+\.googleapis\.com$/u);
      expect(needsClientId(entry)).toBe(true);
      expect(entry.summary).toContain('your own Google OAuth client');
    }
  });

  it('asks Gmail for no scope that can delete or relabel mail', () => {
    const { signIn } = platform('gmail');
    expect(signIn.kind === 'oauth' ? signIn.scopes : []).toEqual([
      'https://www.googleapis.com/auth/gmail.readonly',
      'https://www.googleapis.com/auth/gmail.compose',
    ]);
  });

  it('pins the version of every local package and marks it as community work', () => {
    const local = DOCUMENT_PLATFORMS.filter((entry) => entry.transport.kind === 'stdio');
    expect(local.map((entry) => entry.id)).toEqual(['obsidian']);
    for (const entry of local) {
      const args = entry.transport.kind === 'stdio' ? entry.transport.args : [];
      expect(args.some((argument) => /@\d+\.\d+\.\d+$/u.test(argument))).toBe(true);
      expect(entry.publisher).toBe('community');
    }
  });
});
