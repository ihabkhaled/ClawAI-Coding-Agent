import { describe, expect, it } from 'vitest';

import { matchesPlatform } from '../../src/core/platforms/platform-match';
import { buildPlatformServer } from '../../src/core/platforms/platform-server';

import { hostedPlatform } from './platform-connection.helpers';

import type { PlatformEntry } from '../../src/core/platforms/platform-catalog.types';

function written(entry: PlatformEntry, values: Record<string, string> = {}) {
  const built = buildPlatformServer(entry, values);
  if (!built.ok) throw new Error(built.problem);
  return built.server;
}

/** The vendor moved its server in a later release: the catalogue entry now has a new address. */
const moved: PlatformEntry = {
  ...hostedPlatform,
  transport: { kind: 'http', url: 'https://{site}.mcp.example.com/v2' },
  previousUrls: ['https://{site}.example.com/mcp'],
};

describe('a platform whose address changed in a release', () => {
  const before = written(hostedPlatform, { site: 'acme' });

  it('is edited, and was always shown so, when the entry carries no earlier address', () => {
    const noHistory: PlatformEntry = { ...moved };
    delete (noHistory as { previousUrls?: unknown }).previousUrls;
    expect(matchesPlatform(noHistory, before)).toBe(false);
  });

  it('still counts as this platform when the earlier address is listed', () => {
    expect(matchesPlatform(moved, before)).toBe(true);
  });

  it('counts the new address too', () => {
    expect(matchesPlatform(moved, written(moved, { site: 'acme' }))).toBe(true);
  });

  it('does not take an address the user wrote for another host', () => {
    const other = { ...before, url: 'https://acme.evil.example/mcp' };
    expect(matchesPlatform(moved, other)).toBe(false);
  });

  it('keeps an earlier address inside its own placeholder rules', () => {
    const crossing = { ...before, url: 'https://a/b.example.com/mcp' };
    expect(matchesPlatform(moved, crossing)).toBe(false);
  });
});
