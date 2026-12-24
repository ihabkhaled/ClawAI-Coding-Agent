import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { importContract, parseContract } from '../../src/sdk/contract-import';
import {
  CONTRACT_MAX_FILE_BYTES,
  CONTRACT_MAX_OPERATIONS,
} from '../../src/sdk/contract-tool.constants';

const openapi = {
  openapi: '3.0.3',
  info: { title: 'Pets' },
  servers: [{ url: 'https://api.test/v1' }],
  components: { schemas: { Pet: { type: 'object', required: ['id', 'name'] } } },
  paths: {
    '/pets/{petId}': {
      parameters: [{ name: 'petId', in: 'path', required: true, schema: { example: 7 } }],
      get: {
        operationId: 'getPet',
        parameters: [
          { name: 'view', in: 'query', required: true, schema: { enum: ['full'] } },
          { name: 'api_key', in: 'query', required: true, example: 'zzz' },
        ],
        responses: {
          '200': {
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Pet' } } },
          },
          '4XX': {},
        },
      },
    },
    '/owners/{ownerId}': { get: { responses: {} } },
  },
};

const postman = {
  info: {
    name: 'Col',
    schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
  },
  auth: { type: 'bearer', bearer: [{ key: 'token', value: 'auth-block-value' }] },
  variable: [
    { key: 'baseUrl', value: 'https://prod.test' },
    { key: 'apiToken', value: 'variable-value' },
  ],
  item: [
    {
      name: 'folder',
      item: [
        {
          name: 'list',
          request: {
            method: 'get',
            url: { raw: '{{baseUrl}}/items?page=1&access_token=query-value' },
            header: [
              { key: 'Authorization', value: 'Bearer header-value' },
              { key: 'Cookie', value: 'c=1' },
              { key: 'Accept', value: 'application/json' },
            ],
          },
          response: [{ code: 200 }, { code: 200 }],
        },
        { name: 'secret path', request: { url: '{{baseUrl}}/x/{{apiToken}}' } },
      ],
    },
  ],
};

describe('contract import: OpenAPI 3', () => {
  it('fills parameters, follows local references and drops secret query names', () => {
    const [first, second] = parseContract(JSON.stringify(openapi)).operations;
    expect(first).toMatchObject({
      name: 'getPet',
      method: 'GET',
      target: '/pets/7?view=full',
      statuses: ['200', '4XX'],
      contentTypes: ['application/json'],
      requiredKeys: ['id', 'name'],
      unresolved: undefined,
    });
    expect(second?.unresolved).toContain('ownerId');
  });

  it('reads the plain types of top-level properties and leaves unclear ones unchecked', () => {
    const properties = {
      id: { type: 'integer' },
      name: { type: 'string', nullable: true },
      tags: { type: ['array', 'null'] },
      owner: { $ref: '#/components/schemas/Owner' },
      mixed: { oneOf: [{ type: 'string' }] },
      odd: { type: 'file' },
      half: { type: ['string', 'file'] },
    };
    const [operation] = parseContract(
      JSON.stringify({
        openapi: '3.1.0',
        components: { schemas: { Owner: { type: 'object' } } },
        paths: {
          '/pets': {
            get: {
              responses: {
                '201': { content: { 'application/json': { schema: { properties } } } },
              },
            },
          },
        },
      }),
    ).operations;
    expect(operation).toMatchObject({ bodyStatus: '201' });
    expect(operation?.propertyTypes).toEqual([
      { name: 'id', types: ['integer'] },
      { name: 'name', types: ['string', 'null'] },
      { name: 'tags', types: ['array', 'null'] },
      { name: 'owner', types: ['object'] },
    ]);
  });

  it('reads a documented list through its items', () => {
    const schema = {
      type: 'array',
      items: { type: 'object', required: ['id'], properties: { id: { type: 'integer' } } },
    };
    const [operation] = parseContract(
      JSON.stringify({
        openapi: '3.0.0',
        paths: {
          '/items': {
            get: { responses: { '200': { content: { 'application/json': { schema } } } } },
          },
        },
      }),
    ).operations;
    expect(operation).toMatchObject({ bodyList: true, requiredKeys: ['id'] });
    expect(operation?.propertyTypes).toEqual([{ name: 'id', types: ['integer'] }]);
  });

  it('caps the number of operations and counts the rest', () => {
    const paths = Object.fromEntries(
      Array.from({ length: CONTRACT_MAX_OPERATIONS + 3 }, (_, i) => [
        `/p${String(i)}`,
        { get: {} },
      ]),
    );
    const collection = parseContract(JSON.stringify({ openapi: '3.1.0', paths }));
    expect(collection.operations).toHaveLength(CONTRACT_MAX_OPERATIONS);
    expect(collection.omitted).toBe(3);
  });

  it('survives a reference loop and ignores remote and prototype references', () => {
    const collection = parseContract(
      JSON.stringify({
        openapi: '3.0.0',
        components: { a: { $ref: '#/components/a' } },
        paths: {
          '/a': { get: { parameters: [{ $ref: '#/components/a' }, { $ref: 'http://x.test/p' }] } },
          '/b': { get: { parameters: [{ $ref: '#/__proto__/constructor' }] } },
        },
      }),
    );
    expect(collection.operations).toHaveLength(2);
  });
});

describe('contract import: path items that cannot be read', () => {
  const read = (paths: object, components: object = {}) =>
    parseContract(JSON.stringify({ openapi: '3.1.0', components, paths }));

  it('names an external reference, a reference loop and a missing target instead of dropping them', () => {
    const collection = read(
      {
        '/ok': { get: {} },
        '/external': { $ref: './paths/pets.json' },
        '/remote': { $ref: 'https://spec.test/paths.json#/pets' },
        '/self': { $ref: '#/paths/~1self' },
        '/loop': { $ref: '#/components/pathItems/a' },
        '/gone': { $ref: '#/components/pathItems/none' },
        '/scalar': 'not an object',
      },
      {
        pathItems: {
          a: { $ref: '#/components/pathItems/b' },
          b: { $ref: '#/components/pathItems/a' },
        },
      },
    );

    expect(collection.operations.map((operation) => operation.name)).toEqual(['GET /ok']);
    expect(collection.unread).toEqual([
      '/external',
      '/remote',
      '/self',
      '/loop',
      '/gone',
      '/scalar',
    ]);
  });

  it('follows a local reference, and keeps operations written beside an unreadable one', () => {
    const collection = read(
      {
        '/local': { $ref: '#/components/pathItems/pet' },
        '/mixed': { $ref: './more.json', head: {} },
        '/empty': {},
        'x-note': { $ref: './ignored.json' },
      },
      { pathItems: { pet: { get: {} } } },
    );

    expect(collection.operations.map((operation) => operation.name)).toEqual([
      'GET /local',
      'HEAD /mixed',
    ]);
    expect(collection.unread).toEqual(['/mixed']);
  });

  it('bounds the names it keeps and counts the rest', () => {
    const paths = Object.fromEntries(
      Array.from({ length: CONTRACT_MAX_OPERATIONS + 2 }, (_, index) => [
        `/p${String(index)}`,
        { $ref: './x.json' },
      ]),
    );
    const collection = read(paths);

    expect(collection.unread).toHaveLength(CONTRACT_MAX_OPERATIONS);
    expect(collection.omitted).toBe(2);
  });
});

describe('contract import: nothing vanishes', () => {
  it('lists options and trace operations, so they are counted', () => {
    const paths = { '/a': { options: {}, trace: {} } };
    const collection = parseContract(JSON.stringify({ openapi: '3.0.0', paths }));
    expect(collection.operations.map((operation) => operation.method)).toEqual([
      'OPTIONS',
      'TRACE',
    ]);
  });

  it('names a Postman folder nested too deep to read', () => {
    let folder: object = { name: 'bottom', item: [{ request: { url: 'https://a.test/x' } }] };
    for (let depth = 0; depth < 10; depth += 1) folder = { name: 'f', item: [folder] };
    const collection = parseContract(
      JSON.stringify({
        info: { name: 'deep', schema: 'https://schema.test/collection/v2.1.0/' },
        item: [folder],
      }),
    );
    expect(collection.operations).toHaveLength(0);
    expect(collection.unread).toHaveLength(1);
  });
});

describe('contract import: Postman', () => {
  it('keeps no credential from headers, query, auth block or secret variables', () => {
    const collection = parseContract(JSON.stringify(postman));
    expect(collection.operations[0]).toMatchObject({
      method: 'GET',
      target: 'https://prod.test/items?page=1',
      headers: { accept: 'application/json' },
      statuses: ['200'],
    });
    expect(collection.operations[1]?.unresolved).toBeDefined();
    expect(JSON.stringify(collection)).not.toMatch(/(auth-block|header|query|variable)-value/u);
  });

  it('uses only the path when the caller gives the base URL', () => {
    const collection = parseContract(JSON.stringify(postman), { rebase: true });
    expect(collection.operations[0]?.target).toBe('/items?page=1');
  });
});

describe('contract import: files and refusals', () => {
  let workspace: string;
  let outside: string;

  beforeAll(async () => {
    workspace = await mkdtemp(path.join(tmpdir(), 'contract-ws-'));
    outside = await mkdtemp(path.join(tmpdir(), 'contract-out-'));
    await writeFile(path.join(workspace, 'api.json'), JSON.stringify(openapi));
    await writeFile(path.join(workspace, 'big.json'), ' '.repeat(CONTRACT_MAX_FILE_BYTES + 1));
    await writeFile(path.join(outside, 'api.json'), JSON.stringify(openapi));
  });

  afterAll(async () => {
    await rm(workspace, { recursive: true, force: true });
    await rm(outside, { recursive: true, force: true });
  });

  it('reads a file in the workspace', async () => {
    await expect(importContract(workspace, 'api.json')).resolves.toMatchObject({ title: 'Pets' });
  });

  it('refuses a path outside the workspace, an oversized file and a folder', async () => {
    await expect(importContract(workspace, path.join(outside, 'api.json'))).rejects.toThrow(
      'escapes',
    );
    await expect(importContract(workspace, 'big.json')).rejects.toThrow('over');
    await expect(importContract(workspace, '.')).rejects.toThrow('not a file');
  });

  it('refuses YAML without quoting it, and an unknown format', () => {
    const yaml = (): unknown => parseContract('openapi: 3.0.0\nnote: quoted-marker');
    expect(yaml).toThrow('not valid JSON');
    expect(yaml).not.toThrow('quoted-marker');
    expect(() => parseContract('{"swagger":"2.0"}')).toThrow('neither');
  });
});

describe('contract file bounds', () => {
  const spec = (parameters: unknown[], path = '/a') =>
    JSON.stringify({ openapi: '3.0.3', paths: { [path]: { get: { parameters, responses: {} } } } });

  it('does not expand an operation with too many parameters or too long a path', () => {
    const many = Array.from({ length: 500 }, (_, index) => ({
      name: `q${String(index)}`,
      in: 'query',
      required: true,
      example: 1,
    }));
    const huge = [{ name: 'a', in: 'path', example: 'x'.repeat(100_000) }];

    for (const text of [spec(many), spec(huge, `/${'{a}'.repeat(10_000)}`)]) {
      const [operation] = parseContract(text, {}).operations;
      expect(operation?.unresolved).toBeDefined();
      expect(operation?.target.length).toBeLessThanOrEqual(10_000 * 3 + 1);
    }
  });

  it('drops credential-named query values, however the name is written', () => {
    const raw =
      'https://api.test/a?jwt=V1&pwd=V2&sid=V3&to%6Ben=V4&cookie=V5&sas=V6&code=V7&page=2';
    const text = JSON.stringify({
      info: { name: 'c', schema: 'https://schema.test/collection/v2.1.0/' },
      item: [{ request: { url: raw } }],
    });

    expect(parseContract(text, {}).operations[0]?.target).toBe('https://api.test/a?page=2');
  });
});
