import { describe, expect, it } from 'vitest';

import { DATA_PLATFORMS } from '../../src/core/platforms/catalog/data-platforms';

import type { PlatformEntry } from '../../src/core/platforms/platform-catalog.types';

const PLACEHOLDER = /\{([A-Za-z]+)\}/gu;

function entry(id: string): PlatformEntry {
  const found = DATA_PLATFORMS.find((platform) => platform.id === id);
  if (found === undefined) {
    throw new Error(`Missing platform ${id}`);
  }
  return found;
}

function templates(platform: PlatformEntry): readonly string[] {
  const { transport } = platform;
  return transport.kind === 'http'
    ? [transport.url]
    : [...transport.args, ...Object.values(transport.env ?? {})];
}

function placeholders(platform: PlatformEntry): readonly string[] {
  const names = templates(platform).flatMap((text) =>
    [...text.matchAll(PLACEHOLDER)].map((match) => match[1] ?? ''),
  );
  return [...new Set(names)].sort();
}

function accepts(platform: PlatformEntry, inputId: string, value: string): boolean {
  const input = platform.inputs?.find(({ id }) => id === inputId);
  if (input === undefined) {
    throw new Error(`Missing input ${inputId}`);
  }
  return new RegExp(input.pattern, 'u').test(value);
}

describe('data, business, AI and developer platforms', () => {
  it('lists every platform once under a valid server name', () => {
    const ids = DATA_PLATFORMS.map(({ id }) => id);
    expect(ids.length).toBeGreaterThanOrEqual(40);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) {
      expect(id).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u);
    }
  });

  it.each(DATA_PLATFORMS)('$id is complete and shows a short summary', (platform) => {
    expect(platform.name.length).toBeGreaterThan(0);
    expect(platform.summary.length).toBeLessThanOrEqual(120);
    expect(platform.summary.endsWith('.')).toBe(true);
    expect(platform.checkedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/u);
    expect(new URL(platform.docsUrl).protocol).toBe('https:');
  });

  it.each(DATA_PLATFORMS)('$id asks for exactly the inputs its template uses', (platform) => {
    const inputIds = (platform.inputs ?? []).map(({ id }) => id).sort();
    expect(placeholders(platform)).toEqual(inputIds);
    for (const input of platform.inputs ?? []) {
      expect(input.pattern.startsWith('^')).toBe(true);
      expect(input.pattern.endsWith('$')).toBe(true);
      expect(accepts(platform, input.id, input.placeholder ?? '')).toBe(true);
    }
  });

  it.each(DATA_PLATFORMS)('$id uses https or an exactly pinned package', (platform) => {
    const { transport } = platform;
    if (transport.kind === 'http') {
      const url = new URL(transport.url.replace(PLACEHOLDER, 'example'));
      expect(url.protocol).toBe('https:');
      expect(url.username).toBe('');
      expect(url.port).toBe('');
      expect(transport.url).not.toMatch(/key=|token=|secret=/iu);
      return;
    }
    expect(transport.args.filter((arg) => /@\d+\.\d+\.\d+$/u.test(arg))).toHaveLength(1);
    expect(transport.args.join(' ')).not.toContain('@latest');
  });

  it.each(DATA_PLATFORMS)('$id never places its token in a visible variable', (platform) => {
    const { signIn, transport } = platform;
    if (signIn.kind !== 'token') {
      return;
    }
    expect(new URL(signIn.createUrl).protocol).toBe('https:');
    if (signIn.placement.in === 'env') {
      expect(transport.kind).toBe('stdio');
      const env = transport.kind === 'stdio' ? (transport.env ?? {}) : {};
      expect(Object.keys(env)).not.toContain(signIn.placement.name);
    }
  });

  it('warns that payment platforms can move money', () => {
    for (const id of ['stripe', 'square', 'paddle', 'revenuecat']) {
      expect(entry(id).summary).toContain('move money');
      expect(entry(id).summary).toMatch(/read-only|restricted/u);
    }
  });

  it('refuses a host input that could redirect the address', () => {
    const attacks = [
      'evil.example/path',
      'user@evil.example',
      'evil.example:8443',
      'evil.example?x=1',
      'evil.example#x',
      'https://evil.example',
      'localhost',
      '127.0.0.1',
      '169.254.169.254',
      '',
    ];
    for (const id of ['looker', 'metabase', 'n8n', 'sourcegraph', 'strapi', 'tableau']) {
      for (const attack of attacks) {
        expect(accepts(entry(id), 'host', attack)).toBe(false);
      }
    }
  });

  it('keeps vendor regions and dbt hosts inside the vendor domain', () => {
    expect(accepts(entry('mixpanel'), 'server', 'mcp-eu')).toBe(true);
    expect(accepts(entry('mixpanel'), 'server', 'evil.example/')).toBe(false);
    expect(accepts(entry('langsmith'), 'server', 'eu.api')).toBe(true);
    expect(accepts(entry('langsmith'), 'server', 'xapi')).toBe(false);
    expect(accepts(entry('langfuse'), 'server', 'us.cloud')).toBe(true);
    expect(accepts(entry('kong-konnect'), 'region', 'cn')).toBe(false);
    expect(accepts(entry('dbt'), 'host', 'cloud.getdbt.com')).toBe(true);
    expect(accepts(entry('dbt'), 'host', 'abc123.us1.dbt.com.evil.example')).toBe(false);
  });

  it('lists HubSpot with its own client id and an optional client secret', () => {
    const { signIn, transport } = entry('hubspot');
    expect(transport).toEqual({ kind: 'http', url: 'https://mcp.hubspot.com' });
    expect(signIn).toEqual({ kind: 'oauth', needsClientId: true, clientSecret: 'optional' });
  });

  it('leaves out servers that are retired or unconfirmed', () => {
    const ids = DATA_PLATFORMS.map(({ id }) => id);
    for (const id of ['paypal', 'pipedrive', 'salesforce', 'browserbase', 'segment']) {
      expect(ids).not.toContain(id);
    }
  });
});
