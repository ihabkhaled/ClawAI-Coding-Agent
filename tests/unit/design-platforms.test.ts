import { describe, expect, it } from 'vitest';

import {
  mcpHttpCredentialSchema,
  mcpStdioCredentialSchema,
} from '../../src/core/mcp/mcp-credential-schema';
import { DESIGN_PLATFORMS } from '../../src/core/platforms/catalog/design-platforms';
import { buildPlatformServer, platformTarget } from '../../src/core/platforms/platform-server';

import type { PlatformEntry } from '../../src/core/platforms/platform-catalog.types';

const ROWS = DESIGN_PLATFORMS.map((platform) => [platform.id, platform] as const);

function entry(id: string): PlatformEntry {
  const found = DESIGN_PLATFORMS.find((platform) => platform.id === id);
  if (found === undefined) throw new Error(`Missing platform ${id}`);
  return found;
}

function target(id: string): string {
  const built = buildPlatformServer(entry(id), {});
  if (!built.ok) throw new Error(`${id} does not build: ${built.problem}`);
  return platformTarget(built.server);
}

describe('design platforms', () => {
  it('has unique ids and names', () => {
    const ids = DESIGN_PLATFORMS.map((platform) => platform.id);
    expect(ids.length).toBeGreaterThanOrEqual(20);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(DESIGN_PLATFORMS.map((platform) => platform.name)).size).toBe(ids.length);
  });

  it.each(ROWS)('%s has a short summary, a group and an https source', (_id, platform) => {
    expect(platform.summary.length).toBeLessThanOrEqual(120);
    expect(platform.summary.endsWith('.')).toBe(true);
    expect(['design', 'diagrams']).toContain(platform.category);
    expect(platform.publisher).toBe('vendor');
    expect(new URL(platform.docsUrl).protocol).toBe('https:');
  });

  it.each(ROWS)('%s builds a server without asking for a value', (_id, platform) => {
    expect(platform.inputs).toBeUndefined();
    expect(buildPlatformServer(platform, {}, { clientId: 'client-1' }).ok).toBe(true);
  });

  it.each(ROWS)('%s signs in through a placement the MCP client accepts', (_id, platform) => {
    const { signIn, transport } = platform;
    if (signIn.kind !== 'token') return;
    expect(new URL(signIn.createUrl).protocol).toBe('https:');
    const schema = transport.kind === 'http' ? mcpHttpCredentialSchema : mcpStdioCredentialSchema;
    expect(schema.safeParse({ placement: signIn.placement }).success).toBe(true);
  });

  it('groups whiteboards and diagram tools together', () => {
    for (const id of ['drawio', 'excalidraw', 'mermaid-chart', 'lucid', 'miro', 'eraser']) {
      expect(entry(id).category).toBe('diagrams');
    }
  });

  it('shows the exact address or command of the platforms the owner named', () => {
    expect(target('google-stitch')).toBe('https://stitch.googleapis.com/mcp');
    expect(target('drawio')).toBe('https://mcp.draw.io/mcp');
    expect(target('shadcn')).toMatch(/^npx -y shadcn@\d+\.\d+\.\d+ mcp$/u);
  });
});

describe('design platforms fail closed', () => {
  it('refuses Figma until there is a client Figma has approved', () => {
    expect(buildPlatformServer(entry('figma'), {})).toEqual({ ok: false, problem: 'client-id' });
    const built = buildPlatformServer(entry('figma'), {}, { clientId: 'client-1' });
    expect(built.ok && platformTarget(built.server)).toBe('https://mcp.figma.com/mcp');
  });

  it('never puts a token in an address or an argument', () => {
    for (const { transport } of DESIGN_PLATFORMS) {
      const parts = transport.kind === 'http' ? [transport.url] : transport.args;
      for (const part of parts) expect(part).not.toMatch(/token|api.?key|secret|[?#]/iu);
    }
  });

  it('says so when a server without an account receives the drawing', () => {
    const open = DESIGN_PLATFORMS.filter(
      ({ category, signIn }) => category === 'diagrams' && signIn.kind === 'none',
    );
    expect(open.length).toBeGreaterThan(0);
    for (const platform of open) expect(platform.summary).toMatch(/is sent to the .+ server\.$/u);
  });
});
