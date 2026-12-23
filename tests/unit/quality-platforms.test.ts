import { describe, expect, it } from 'vitest';

import { isAdmissibleMcpUrl } from '../../src/core/mcp/mcp-config';
import { QUALITY_PLATFORMS } from '../../src/core/platforms/catalog/quality-platforms';

import type { PlatformEntry } from '../../src/core/platforms/platform-catalog.types';

const PLACEHOLDER = /\{([A-Za-z]+)\}/gu;

function entry(id: string): PlatformEntry {
  const found = QUALITY_PLATFORMS.find((platform) => platform.id === id);
  if (found === undefined) throw new Error(`Missing platform ${id}`);
  return found;
}

/** True when the platform accepts this value for the named input. */
function accepts(platformId: string, inputId: string, value: string): boolean {
  const input = entry(platformId).inputs?.find((candidate) => candidate.id === inputId);
  if (input === undefined) throw new Error(`Missing input ${inputId}`);
  return new RegExp(input.pattern, 'u').test(value);
}

function templates(platform: PlatformEntry): readonly string[] {
  return platform.transport.kind === 'http'
    ? [platform.transport.url]
    : Object.values(platform.transport.env ?? {});
}

/** The address as it is built from the example values shown to the user. */
function exampleUrl(platform: PlatformEntry, template: string): string {
  return template.replace(PLACEHOLDER, (_match, id: string) =>
    encodeURIComponent(platform.inputs?.find((input) => input.id === id)?.placeholder ?? ''),
  );
}

describe('quality platforms', () => {
  it('has unique, well-formed ids and names', () => {
    const ids = QUALITY_PLATFORMS.map((platform) => platform.id);
    expect(ids.length).toBeGreaterThan(30);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(QUALITY_PLATFORMS.map((platform) => platform.name)).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u);
  });

  it.each(QUALITY_PLATFORMS.map((platform) => [platform.id, platform] as const))(
    '%s has a short summary, an https source and a check date',
    (_id, platform) => {
      expect(platform.summary.length).toBeLessThanOrEqual(120);
      expect(platform.summary.endsWith('.')).toBe(true);
      expect(new URL(platform.docsUrl).protocol).toBe('https:');
      expect(platform.checkedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/u);
      if (platform.signIn.kind === 'token') {
        expect(new URL(platform.signIn.createUrl).protocol).toBe('https:');
      }
    },
  );

  it.each(QUALITY_PLATFORMS.map((platform) => [platform.id, platform] as const))(
    '%s uses every input it asks for, and asks for every value it uses',
    (_id, platform) => {
      const used = templates(platform).flatMap((template) =>
        [...template.matchAll(PLACEHOLDER)].map((match) => match[1]),
      );
      const declared = (platform.inputs ?? []).map((input) => input.id);
      expect([...new Set(used)].sort()).toEqual([...declared].sort());
      for (const input of platform.inputs ?? []) {
        expect(input.pattern.startsWith('^')).toBe(true);
        expect(input.pattern.endsWith('$')).toBe(true);
        expect(new RegExp(input.pattern, 'u').test(input.placeholder ?? '')).toBe(true);
      }
    },
  );

  it('builds an address the MCP client accepts for every hosted server', () => {
    for (const platform of QUALITY_PLATFORMS) {
      if (platform.transport.kind !== 'http') continue;
      const url = exampleUrl(platform, platform.transport.url);
      expect(url.startsWith('https://')).toBe(true);
      expect(isAdmissibleMcpUrl(url)).toBe(true);
    }
  });

  it('pins an exact version for every local package', () => {
    for (const platform of QUALITY_PLATFORMS) {
      if (platform.transport.kind !== 'stdio') continue;
      const { args } = platform.transport;
      expect(args.some((arg) => /[@:]\d+(?:\.\d+)+$/u.test(arg))).toBe(true);
      expect(args.some((arg) => arg.includes('latest'))).toBe(false);
    }
  });

  it('passes each docker variable by name, so no value lands on the command line', () => {
    for (const platform of QUALITY_PLATFORMS) {
      const { transport, signIn } = platform;
      if (transport.kind !== 'stdio' || transport.command !== 'docker') continue;
      const passed = transport.args.filter((_arg, index) => transport.args[index - 1] === '-e');
      const needed = Object.keys(transport.env ?? {});
      if (signIn.kind === 'token' && signIn.placement.in === 'env') {
        needed.push(signIn.placement.name);
      }
      expect([...passed].sort()).toEqual([...needed].sort());
    }
  });

  it('leaves out secret stores that could hand a secret value to the model', () => {
    const text = JSON.stringify(QUALITY_PLATFORMS).toLowerCase();
    expect(text).not.toContain('vault');
    expect(text).not.toContain('1password');
  });

  it('never carries a value for a secret variable', () => {
    for (const { transport, signIn } of QUALITY_PLATFORMS) {
      if (transport.kind !== 'stdio' || signIn.kind !== 'token') continue;
      if (signIn.placement.in !== 'env') continue;
      expect(Object.keys(transport.env ?? {})).not.toContain(signIn.placement.name);
    }
  });
});

describe('quality platform inputs under abuse', () => {
  it.each([
    ['datadog', 'site', 'datadoghq.com.attacker.example'],
    ['datadog', 'site', 'attacker.example/datadoghq.com'],
    ['new-relic', 'host', 'mcp-newrelic.com'],
    ['sonarqube-cloud', 'host', 'apixsonarcloud.io'],
    ['pagerduty', 'host', 'mcp.pagerduty.com@attacker.example'],
    ['dynatrace', 'environment', 'abc.attacker.example/'],
    ['checkmarx', 'host', 'ast.checkmarx.net.attacker.example'],
    ['checkmarx', 'tenant', '../../other'],
    ['okta', 'org', 'my-company.okta.com.attacker.example'],
    ['elastic', 'host', 'user@attacker.example'],
    ['elastic', 'host', 'kibana.example.com/path'],
  ])('%s refuses %s = %s', (platformId, inputId, value) => {
    expect(accepts(platformId, inputId, value)).toBe(false);
  });

  it('sends a token over plain http to this computer only', () => {
    expect(accepts('grafana', 'url', 'http://localhost:3000')).toBe(true);
    expect(accepts('grafana', 'url', 'http://grafana.example.com')).toBe(false);
    expect(accepts('grafana', 'url', 'http://localhost.attacker.example')).toBe(false);
    expect(accepts('sonarqube-server', 'url', 'http://sonarqube.example.com')).toBe(false);
  });

  it('refuses credentials, spaces and line breaks in an address', () => {
    for (const value of [
      'https://user:pass@grafana.example.com',
      'https://grafana.example.com --flag',
      'https://grafana.example.com\n',
      'file:///etc/hosts',
    ]) {
      expect(accepts('grafana', 'url', value)).toBe(false);
      expect(accepts('prometheus', 'url', value)).toBe(false);
      expect(accepts('sonarqube-server', 'url', value)).toBe(false);
    }
  });

  it('accepts every documented region', () => {
    expect(accepts('datadog', 'site', 'us5.datadoghq.com')).toBe(true);
    expect(accepts('datadog', 'site', 'datadoghq.eu')).toBe(true);
    expect(accepts('new-relic', 'host', 'mcp.eu.newrelic.com')).toBe(true);
    expect(accepts('qase', 'host', 'mcp-eu.qase.io')).toBe(true);
    expect(accepts('checkmarx', 'host', 'eu.ast.checkmarx.net')).toBe(true);
  });
});
