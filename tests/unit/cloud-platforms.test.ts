import { describe, expect, it } from 'vitest';

import { isAdmissibleMcpUrl } from '../../src/core/mcp/mcp-config';
import {
  mcpHttpCredentialSchema,
  mcpStdioCredentialSchema,
} from '../../src/core/mcp/mcp-credential-schema';
import { CLOUD_PLATFORMS } from '../../src/core/platforms/catalog/cloud-platforms';

import type { PlatformEntry } from '../../src/core/platforms/platform-catalog.types';

const PLACEHOLDER = /\{([A-Za-z]+)\}/gu;
const ROWS = CLOUD_PLATFORMS.map((platform) => [platform.id, platform] as const);

function entry(id: string): PlatformEntry {
  const found = CLOUD_PLATFORMS.find((platform) => platform.id === id);
  if (found === undefined) throw new Error(`Missing platform ${id}`);
  return found;
}

function accepts(platformId: string, inputId: string, value: string): boolean {
  const input = entry(platformId).inputs?.find((candidate) => candidate.id === inputId);
  if (input === undefined) throw new Error(`Missing input ${inputId}`);
  return new RegExp(input.pattern, 'u').test(value);
}

function templates({ transport }: PlatformEntry): readonly string[] {
  return transport.kind === 'http' ? [transport.url] : Object.values(transport.env ?? {});
}

function environment(id: string): Readonly<Record<string, string>> {
  const { transport } = entry(id);
  return transport.kind === 'stdio' ? (transport.env ?? {}) : {};
}

function argumentsOf(id: string): readonly string[] {
  const { transport } = entry(id);
  return transport.kind === 'stdio' ? transport.args : [];
}

function urlOf(id: string): string {
  const { transport } = entry(id);
  return transport.kind === 'http' ? transport.url : '';
}

describe('cloud platforms', () => {
  it('has unique, well-formed ids and unique names', () => {
    const ids = CLOUD_PLATFORMS.map((platform) => platform.id);
    expect(ids.length).toBeGreaterThanOrEqual(40);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(CLOUD_PLATFORMS.map((platform) => platform.name)).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u);
  });

  it.each(ROWS)('%s has a short summary, an https source and a check date', (_id, platform) => {
    expect(platform.summary.length).toBeLessThanOrEqual(120);
    expect(platform.summary.endsWith('.')).toBe(true);
    expect(['cloud', 'database']).toContain(platform.category);
    expect(new URL(platform.docsUrl).protocol).toBe('https:');
    expect(platform.checkedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/u);
  });

  it.each(ROWS)('%s asks for exactly the values it uses', (_id, platform) => {
    const used = templates(platform).flatMap((template) =>
      [...template.matchAll(PLACEHOLDER)].map((match) => match[1]),
    );
    const inputs = platform.inputs ?? [];
    expect([...new Set(used)].sort()).toEqual(inputs.map((input) => input.id).sort());
    for (const input of inputs) {
      expect(input.pattern.startsWith('^') && input.pattern.endsWith('$')).toBe(true);
      expect(new RegExp(input.pattern, 'u').test(input.placeholder ?? '')).toBe(true);
    }
  });

  it.each(ROWS)('%s signs in through a placement the MCP client accepts', (_id, platform) => {
    const { signIn, transport } = platform;
    if (signIn.kind !== 'token') return;
    expect(new URL(signIn.createUrl).protocol).toBe('https:');
    const schema = transport.kind === 'http' ? mcpHttpCredentialSchema : mcpStdioCredentialSchema;
    expect(schema.safeParse({ placement: signIn.placement }).success).toBe(true);
    if (transport.kind === 'stdio' && signIn.placement.in === 'env') {
      expect(Object.keys(transport.env ?? {})).not.toContain(signIn.placement.name);
    }
  });

  it('builds an https address the MCP client accepts for every hosted server', () => {
    for (const platform of CLOUD_PLATFORMS) {
      if (platform.transport.kind !== 'http') continue;
      const url = platform.transport.url.replace(PLACEHOLDER, (_match, id: string) =>
        encodeURIComponent(platform.inputs?.find((input) => input.id === id)?.placeholder ?? ''),
      );
      expect(url.startsWith('https://')).toBe(true);
      expect(isAdmissibleMcpUrl(url)).toBe(true);
    }
  });

  it('pins an exact version for every local package', () => {
    for (const { transport } of CLOUD_PLATFORMS) {
      if (transport.kind !== 'stdio') continue;
      expect(transport.args.some((arg) => /@\d+\.\d+\.\d+$/u.test(arg))).toBe(true);
      expect(transport.args.some((arg) => arg.includes('latest'))).toBe(false);
    }
  });
});

describe('cloud platforms are read-only where the server offers it', () => {
  it('passes the documented argument', () => {
    expect(argumentsOf('aws')).toContain('--read-only');
    expect(argumentsOf('azure')).toContain('--read-only');
    expect(argumentsOf('mongodb')).toContain('--readOnly');
    expect(argumentsOf('postgresql')).toContain('--access-mode=restricted');
  });

  it('sets the documented variable', () => {
    expect(environment('kubernetes').ALLOW_ONLY_READONLY_TOOLS).toBe('true');
    expect(environment('bigquery').BIGQUERY_READONLY).toBe('true');
    expect(environment('couchbase').CB_MCP_READ_ONLY_MODE).toBe('true');
    expect(environment('neo4j').NEO4J_MCP_READ_ONLY).toBe('true');
    expect(environment('qdrant').QDRANT_READ_ONLY).toBe('true');
    expect(environment('opensearch').OPENSEARCH_SETTINGS_ALLOW_WRITE).toBe('false');
    expect(environment('influxdb').INFLUX_MCP_TOOL_PROFILE).toBe('readonly');
  });

  it('asks the hosted server for it in the address', () => {
    expect(new URL(urlOf('supabase')).searchParams.get('read_only')).toBe('true');
    expect(new URL(urlOf('neon')).searchParams.get('readonly')).toBe('true');
  });

  it('never opens a Convex production deployment and keeps its values out of the chat', () => {
    const args = argumentsOf('convex');
    expect(args.some((arg) => arg.includes('production'))).toBe(false);
    const disabled = (args[args.indexOf('--disable-tools') + 1] ?? '').split(',');
    expect(disabled).toEqual(
      expect.arrayContaining(['run', 'envGet', 'envList', 'envSet', 'envRemove']),
    );
  });
});

describe('cloud platform inputs under abuse', () => {
  it.each([
    ['databricks', 'workspace', 'my-workspace.cloud.databricks.com.attacker.example'],
    ['databricks', 'workspace', 'attacker.example/x.cloud.databricks.com'],
    ['databricks', 'workspace', 'user@x.cloud.databricks.com'],
    ['snowflake', 'account', 'attacker.example/'],
    ['snowflake', 'database', '../../other'],
    ['weaviate', 'host', 'user@attacker.example'],
    ['weaviate', 'host', 'cluster.example.com/path'],
    ['mysql', 'host', '-oProxyCommand'],
    ['mysql', 'port', '3306; drop'],
    ['redis', 'tls', 'no'],
    ['bigquery', 'projectId', 'project id'],
    ['qdrant', 'collection', 'a\nb'],
  ])('%s refuses %s = %s', (platformId, inputId, value) => {
    expect(accepts(platformId, inputId, value)).toBe(false);
  });

  it('sends a password over an unencrypted address to this computer only', () => {
    for (const id of ['opensearch', 'influxdb', 'qdrant']) {
      expect(accepts(id, 'url', 'http://localhost:8181')).toBe(true);
      expect(accepts(id, 'url', 'http://db.example.com:8181')).toBe(false);
      expect(accepts(id, 'url', 'http://localhost.attacker.example')).toBe(false);
      expect(accepts(id, 'url', 'https://user:pass@db.example.com')).toBe(false);
    }
    expect(accepts('neo4j', 'url', 'bolt://localhost:7687')).toBe(true);
    expect(accepts('neo4j', 'url', 'bolt://db.example.com:7687')).toBe(false);
    expect(accepts('couchbase', 'url', 'couchbase://localhost')).toBe(true);
    expect(accepts('couchbase', 'url', 'couchbase://db.example.com')).toBe(false);
  });

  it('accepts the workspace addresses of every Databricks cloud', () => {
    expect(accepts('databricks', 'workspace', 'adb-123.4.azuredatabricks.net')).toBe(true);
    expect(accepts('databricks', 'workspace', 'my-team.gcp.databricks.com')).toBe(true);
  });
});
