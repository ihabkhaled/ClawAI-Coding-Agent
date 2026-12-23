import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { HOOK_EVENTS, lifecycleHookSchema } from '../../src/core/lifecycle-hook';
import {
  mcpServerDeclarationSchema,
  pluginContributionsSchema,
  pluginManifestSchema,
} from '../../src/core/plugin-manifest.schema';
import {
  marketplaceCatalogSchema,
  marketplaceEntrySchema,
} from '../../src/core/plugin-marketplace.schema';
import { matchesSchema } from '../helpers/json-schema-check';
import { manifestJson } from '../helpers/memory-plugin-file-system';

type Json = Record<string, unknown>;

function readJson(...path: string[]): Json {
  return JSON.parse(readFileSync(join(__dirname, '..', '..', ...path), 'utf8')) as Json;
}

const pluginSchema = readJson('schemas', 'clawai-plugin.schema.json');
const catalogSchema = readJson('schemas', 'clawai-marketplace.schema.json');

function node(root: Json, ...path: string[]): Json {
  return path.reduce<unknown>((current, key) => (current as Json)[key], root) as Json;
}

function manifest(overrides: Json = {}): unknown {
  return JSON.parse(manifestJson(overrides));
}

const contributing = (contributes: Json): unknown => manifest({ contributes });
const withHook = (hook: Json): unknown => contributing({ hooks: [hook] });
const withServer = (server: Json, name = 'docs'): unknown =>
  contributing({ mcpServers: { [name]: server } });

const entry = {
  name: 'review-kit',
  publisher: 'acme',
  version: '1.0.0',
  source: 'https://plugins.example/review-kit.zip',
  sha256: 'a'.repeat(64),
};

const catalog = (overrides: Json = {}): unknown => ({
  name: 'Acme plugins',
  plugins: [{ ...entry, ...overrides }],
});

/** Both must give the expected answer: an editor that accepts what the installer refuses misleads. */
function agree(
  schema: Json,
  parser: { safeParse(value: unknown): { success: boolean } },
  sample: unknown,
  expected: boolean,
): void {
  expect({
    parser: parser.safeParse(sample).success,
    schema: matchesSchema(schema, sample),
  }).toEqual({ parser: expected, schema: expected });
}

describe('clawai-plugin.schema.json and the manifest parser', () => {
  it.each<[string, unknown]>([
    ['a full manifest', manifest()],
    ['only the required fields', { name: 'a', publisher: 'b', version: '0.0.1' }],
    ['a prerelease version', manifest({ version: '1.0.0-beta.1' })],
    ['empty contributions', contributing({})],
    ['nested folders', contributing({ skills: ['a/b.c/d e'], agents: ['agents/one.md'] })],
    ['a remote server', withServer({ url: 'https://mcp.example/x' })],
    [
      'a full hook',
      withHook({
        event: 'after-tool',
        command: 'x',
        arguments: ['a'],
        toolGlob: 'git.*',
        blocking: true,
      }),
    ],
  ])('both accept %s', (_label, sample) => {
    agree(pluginSchema, pluginManifestSchema, sample, true);
  });

  it.each<[string, unknown]>([
    ['a list', []],
    ['no publisher', { name: 'a', version: '1.0.0' }],
    ['an unknown field', manifest({ $schema: './x.json' })],
    ['an upper-case name', manifest({ name: 'Review' })],
    ['a name that is too long', manifest({ name: 'a'.repeat(64) })],
    ['a short version', manifest({ version: '1.0' })],
    ['a long description', manifest({ description: 'a'.repeat(1_001) })],
    ['an unknown contribution', contributing({ themes: ['x'] })],
    ['too many folders', contributing({ skills: Array.from({ length: 21 }, () => 'a') })],
    ['an unknown hook event', withHook({ event: 'on-save', command: 'x' })],
    ['a hook with no command', withHook({ event: 'run-end', command: '' })],
    ['an unknown hook field', withHook({ event: 'run-end', command: 'x', cwd: '/' })],
    ['a server with command and url', withServer({ command: 'x', url: 'https://a.example' })],
    ['a server with neither', withServer({})],
    ['a server url that is not one', withServer({ url: 'nowhere' })],
    ['a server name with a space', withServer({ command: 'x' }, 'a b')],
    [
      'too many servers',
      contributing({
        mcpServers: Object.fromEntries(
          Array.from({ length: 21 }, (_, index) => [`s${String(index)}`, { command: 'x' }]),
        ),
      }),
    ],
  ])('both refuse %s', (_label, sample) => {
    agree(pluginSchema, pluginManifestSchema, sample, false);
  });

  it.each([
    '',
    '../outside',
    'a/../b',
    '..',
    './a',
    '/etc',
    'C:/x',
    'a\\b',
    'a//b',
    'a/',
    'nul',
    'a/CON.txt',
    'Lpt1/x',
    'a.',
    'a /b',
    'a*b',
    'a\nb',
    'a:stream',
    'a'.repeat(501),
  ])('both refuse the contribution path %j', (path) => {
    agree(pluginSchema, pluginManifestSchema, contributing({ skills: [path] }), false);
  });

  it.each(['skills', 'a/b', '.hidden/x', 'console', 'com10', 'a..b/c', 'x/null'])(
    'both accept the contribution path %j',
    (path) => {
      agree(pluginSchema, pluginManifestSchema, contributing({ skills: [path] }), true);
    },
  );

  it('offers exactly the fields and hook events the parser knows', () => {
    const keys = (...path: string[]): string[] => Object.keys(node(pluginSchema, ...path)).sort();

    expect(keys('properties')).toEqual(Object.keys(pluginManifestSchema.shape).sort());
    expect(keys('properties', 'contributes', 'properties')).toEqual(
      Object.keys(pluginContributionsSchema.shape).sort(),
    );
    expect(keys('definitions', 'hook', 'properties')).toEqual(
      Object.keys(lifecycleHookSchema.shape).sort(),
    );
    expect(keys('definitions', 'mcpServer', 'properties')).toEqual(
      Object.keys(mcpServerDeclarationSchema.shape).sort(),
    );
    expect(node(pluginSchema, 'definitions', 'hook', 'properties', 'event').enum).toEqual([
      ...HOOK_EVENTS,
    ]);
  });
});

describe('clawai-marketplace.schema.json and the catalog parser', () => {
  it.each<[string, unknown]>([
    ['a catalog with one plugin', catalog()],
    ['an empty catalog', { name: 'Empty', plugins: [] }],
    ['a signed entry', catalog({ signature: 'c2ln', description: 'Review helpers' })],
    ['a relative source', catalog({ source: './review-kit' })],
  ])('both accept %s', (_label, sample) => {
    agree(catalogSchema, marketplaceCatalogSchema, sample, true);
  });

  it.each<[string, unknown]>([
    ['no plugins field', { name: 'Acme' }],
    ['an empty name', { name: '', plugins: [] }],
    ['an unknown field', { name: 'Acme', plugins: [], owner: 'x' }],
    ['an entry with no digest', catalog({ sha256: undefined })],
    ['an upper-case digest', catalog({ sha256: 'A'.repeat(64) })],
    ['a short digest', catalog({ sha256: 'a'.repeat(63) })],
    ['an empty source', catalog({ source: '' })],
    ['a long signature', catalog({ signature: 'a'.repeat(201) })],
    ['an unknown entry field', catalog({ verified: true })],
    ['too many plugins', { name: 'Acme', plugins: Array.from({ length: 501 }, () => entry) }],
  ])('both refuse %s', (_label, sample) => {
    agree(catalogSchema, marketplaceCatalogSchema, sample, false);
  });

  it('offers exactly the fields the parser knows', () => {
    expect(Object.keys(node(catalogSchema, 'properties')).sort()).toEqual(
      Object.keys(marketplaceCatalogSchema.shape).sort(),
    );
    expect(Object.keys(node(catalogSchema, 'definitions', 'entry', 'properties')).sort()).toEqual(
      Object.keys(marketplaceEntrySchema.shape).sort(),
    );
  });
});

describe('package.json', () => {
  it.each([
    ['clawai-plugin.json', './schemas/clawai-plugin.schema.json'],
    ['clawai-marketplace.json', './schemas/clawai-marketplace.schema.json'],
  ])('checks %s in the editor', (fileMatch, url) => {
    expect(node(readJson('package.json'), 'contributes', 'jsonValidation')).toContainEqual({
      fileMatch,
      url,
    });
  });
});
