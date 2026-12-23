import { describe, expect, it } from 'vitest';

import { matchesPlatform } from '../../src/core/platforms/platform-match';
import {
  buildPlatformServer,
  fillPlatformUrl,
  platformInputProblem,
  platformTarget,
} from '../../src/core/platforms/platform-server';

import type { PlatformEntry } from '../../src/core/platforms/platform-catalog.types';

const base = {
  name: 'Demo',
  category: 'developer-tools',
  summary: 'A demo.',
  publisher: 'vendor',
  docsUrl: 'https://docs.example.com',
  checkedOn: '2026-12-23',
} as const;

const hosted: PlatformEntry = {
  ...base,
  id: 'demo',
  transport: { kind: 'http', url: 'https://{site}.example.com/mcp/{project}?team={project}' },
  signIn: { kind: 'oauth', needsClientId: false, scopes: ['read'] },
  inputs: [
    { id: 'site', label: 'Site', pattern: '^.+$' },
    { id: 'project', label: 'Project', pattern: '^.+$' },
  ],
};

const local: PlatformEntry = {
  ...base,
  id: 'local-demo',
  transport: {
    kind: 'stdio',
    command: 'npx',
    args: ['-y', 'demo-mcp@1.2.3', '{folder}', '--site={folder}'],
    env: { DEMO_URL: '{folder}' },
  },
  signIn: {
    kind: 'token',
    placement: { in: 'env', name: 'DEMO_TOKEN' },
    createUrl: 'https://example.com/tokens',
  },
  inputs: [{ id: 'folder', label: 'Folder', pattern: '^.+$' }],
};

describe('platformInputProblem', () => {
  const input = { id: 'a', label: 'A', pattern: '^[a-z]+$' };

  it('accepts a value of the expected form', () => {
    expect(platformInputProblem(input, 'abc')).toBeUndefined();
  });

  it.each([
    [undefined, 'missing'],
    ['  ', 'missing'],
    ['a'.repeat(201), 'too-long'],
    ['ab\nc', 'unsafe'],
    ['ab\u202Ec', 'unsafe'],
    ['ABC', 'pattern'],
  ])('refuses %j as %s', (value, problem) => {
    expect(platformInputProblem(input, value)).toBe(problem);
  });
});

describe('an input that may be left empty', () => {
  it('is accepted only when its own pattern says so', () => {
    const optional = { id: 'a', label: 'A', pattern: '^[a-z]*$' };
    expect(platformInputProblem(optional, '')).toBeUndefined();
    const entry: PlatformEntry = {
      ...local,
      transport: {
        kind: 'stdio',
        command: 'npx',
        args: ['demo-mcp@1.2.3'],
        env: { DEMO_SITE: '{a}' },
      },
      inputs: [optional],
    };
    expect(buildPlatformServer(entry, { a: '' })).toMatchObject({
      ok: true,
      setting: { env: { DEMO_SITE: '' } },
    });
  });
});

describe('fillPlatformUrl', () => {
  const template = 'https://{site}.example.com/mcp/{project}';

  it('encodes values in the path and keeps the host', () => {
    expect(fillPlatformUrl(template, { site: 'acme', project: 'a b/c?d#e' })).toBe(
      'https://acme.example.com/mcp/a%20b%2Fc%3Fd%23e',
    );
  });

  it.each([
    'evil.test/',
    'evil.test#',
    'evil.test?',
    'user@evil.test',
    'evil.test:443',
    'a..b',
    'a\\b',
    '-a',
    '',
    '\u0430cme',
  ])('refuses the host value %j', (site) => {
    expect(fillPlatformUrl(template, { site, project: 'p' })).toBeUndefined();
  });

  it('takes a region of several labels before a fixed ending', () => {
    expect(fillPlatformUrl(template, { site: 'eu.api', project: 'p' })).toBe(
      'https://eu.api.example.com/mcp/p',
    );
  });

  it.each(['.', '..'])('refuses the path value %j, which would leave the folder', (project) => {
    expect(fillPlatformUrl(template, { site: 'acme', project })).toBeUndefined();
  });

  it('takes a DNS name at the end of a host, and never an address or a port', () => {
    const own = 'https://mcp.{site}/v1';
    expect(fillPlatformUrl(own, { site: 'eu.example.com' })).toBe('https://mcp.eu.example.com/v1');
    for (const site of ['10.0.0.1', 'example.com:8080', 'example.com/x', 'a@example.com']) {
      expect(fillPlatformUrl(own, { site })).toBeUndefined();
    }
  });

  it('never fills a value a second time', () => {
    expect(fillPlatformUrl(template, { site: 'acme', project: '{site}' })).toBe(
      'https://acme.example.com/mcp/%7Bsite%7D',
    );
  });

  it('refuses a value nobody gave, an inherited name, and a plain http address', () => {
    expect(fillPlatformUrl(template, { site: 'acme' })).toBeUndefined();
    expect(fillPlatformUrl('https://a.example.com/{constructor}', {})).toBeUndefined();
    expect(fillPlatformUrl('http://a.example.com/', {})).toBeUndefined();
  });

  it('accepts an address without a path', () => {
    expect(fillPlatformUrl('https://mcp.example.com', {})).toBe('https://mcp.example.com');
  });
});

describe('a program on this computer', () => {
  it.each(['http://127.0.0.1:3845/mcp', 'http://localhost:3845/mcp', 'http://localhost:3845'])(
    'keeps the fixed address %s',
    (address) => {
      expect(fillPlatformUrl(address, {})).toBe(address);
    },
  );

  it('encodes a value in the path, never in the host or the port', () => {
    expect(fillPlatformUrl('http://localhost:3845/mcp/{name}', { name: 'a/b' })).toBe(
      'http://localhost:3845/mcp/a%2Fb',
    );
    for (const address of [
      'http://{host}:3845/mcp',
      'http://localhost:{port}/mcp',
      'http://localhost:3845@{host}/mcp',
    ]) {
      expect(fillPlatformUrl(address, { host: 'evil.test', port: '1' })).toBeUndefined();
    }
  });

  it.each([
    'http://localhost:80/mcp',
    'http://localhost:99999/mcp',
    'http://localhost:3845@evil.test/mcp',
    'http://localhost.evil.test:3845/mcp',
    'http://10.0.0.1:3845/mcp',
    'http://example.com:3845/mcp',
    'http://[::1]:3845/mcp',
  ])('refuses %s', (address) => {
    expect(fillPlatformUrl(address, {})).toBeUndefined();
  });

  it('builds a setting the MCP reader accepts', () => {
    const entry: PlatformEntry = {
      ...hosted,
      id: 'desktop-demo',
      transport: { kind: 'http', url: 'http://127.0.0.1:3845/mcp' },
      signIn: { kind: 'none' },
      inputs: [],
    };
    const built = buildPlatformServer(entry, {});
    expect(built).toMatchObject({
      ok: true,
      setting: { type: 'http', url: 'http://127.0.0.1:3845/mcp' },
    });
    if (built.ok) expect(matchesPlatform(entry, built.server)).toBe(true);
  });
});

describe('a rule that cannot be read', () => {
  it('refuses every value instead of throwing', () => {
    const input = { id: 'a', label: 'A', pattern: '^(acme$' };
    expect(platformInputProblem(input, 'acme')).toBe('pattern');
    expect(platformInputProblem(input, '')).toBe('pattern');
    const entry: PlatformEntry = { ...local, inputs: [{ ...input, id: 'folder' }] };
    expect(buildPlatformServer(entry, { folder: 'x' })).toMatchObject({
      ok: false,
      problem: 'pattern',
    });
  });
});

describe('buildPlatformServer', () => {
  it('writes an address and the OAuth scopes, with no client id', () => {
    const built = buildPlatformServer(hosted, { site: 'acme', project: 'one' });
    expect(built).toMatchObject({
      ok: true,
      setting: {
        type: 'http',
        url: 'https://acme.example.com/mcp/one?team=one',
        oauth: { scopes: ['read'] },
      },
      server: { name: 'demo', origin: 'user', transport: 'http' },
    });
    expect(JSON.stringify(built)).not.toContain('clientId');
  });

  it('asks for a client id when the vendor needs one, and writes it', () => {
    const entry: PlatformEntry = { ...hosted, signIn: { kind: 'oauth', needsClientId: true } };
    const values = { site: 'acme', project: 'one' };
    expect(buildPlatformServer(entry, values)).toEqual({ ok: false, problem: 'client-id' });
    expect(buildPlatformServer(entry, values, { clientId: 'client-1' })).toMatchObject({
      ok: true,
      setting: { oauth: { clientId: 'client-1', callbackPort: 47_831 } },
    });
  });

  it('writes explicit endpoints, and a client secret only as a flag', () => {
    const endpoints = {
      authorization: 'https://login.example.com/authorize',
      token: 'https://login.example.com/token',
    };
    const written = (clientSecret: 'optional' | 'required', hasClientSecret = false) =>
      buildPlatformServer(
        { ...hosted, signIn: { kind: 'oauth', needsClientId: true, clientSecret, endpoints } },
        { site: 'acme', project: 'one' },
        { clientId: 'client-1', hasClientSecret },
      );
    const oauth = {
      authorizationEndpoint: endpoints.authorization,
      tokenEndpoint: endpoints.token,
      clientSecretRequired: true,
    };
    expect(written('required')).toMatchObject({ ok: true, setting: { oauth } });
    expect(written('optional', true)).toMatchObject({ ok: true, setting: { oauth } });
    expect(JSON.stringify(written('optional'))).not.toContain('clientSecretRequired');
  });

  it('writes a prefix, and the user name of basic', () => {
    const createUrl = 'https://example.com/tokens';
    const values = { site: 'acme', project: 'one' };
    const placement = { in: 'header', name: 'Authorization', prefix: 'ApiKey ' } as const;
    expect(
      buildPlatformServer({ ...hosted, signIn: { kind: 'token', placement, createUrl } }, values),
    ).toMatchObject({ ok: true, setting: { credential: { placement } } });
    const basic: PlatformEntry = {
      ...hosted,
      signIn: { kind: 'token', placement: { in: 'basic' }, createUrl },
    };
    expect(buildPlatformServer(basic, values)).toEqual({ ok: false, problem: 'username' });
    expect(buildPlatformServer(basic, values, { username: 'dev' })).toMatchObject({
      ok: true,
      setting: { credential: { placement: { in: 'basic', username: 'dev' } } },
    });
  });

  it('writes a program as an argument list, and only where its token goes', () => {
    const built = buildPlatformServer(local, { folder: 'C:/my docs' });
    expect(built).toMatchObject({
      ok: true,
      setting: {
        type: 'stdio',
        command: 'npx',
        args: ['-y', 'demo-mcp@1.2.3', 'C:/my docs', '--site=C:/my docs'],
        env: { DEMO_URL: 'C:/my docs' },
        credential: { placement: { in: 'env', name: 'DEMO_TOKEN' } },
      },
    });
  });

  it.each(['--registry=https://evil.test', 'a & calc', '%PATH%', 'a|b', '$(id)', '`id`', 'a"b'])(
    'refuses the argument value %j',
    (folder) => {
      expect(buildPlatformServer(local, { folder })).toEqual({ ok: false, problem: 'address' });
    },
  );

  it('names the input that is wrong', () => {
    expect(buildPlatformServer(hosted, { site: 'acme' })).toEqual({
      ok: false,
      problem: 'missing',
      inputId: 'project',
    });
  });

  it('refuses an entry the settings schema would not read', () => {
    const entry: PlatformEntry = {
      ...local,
      signIn: { kind: 'token', placement: { in: 'bearer' }, createUrl: 'https://example.com' },
    };
    expect(buildPlatformServer(entry, { folder: 'x' })).toEqual({ ok: false, problem: 'invalid' });
  });
});

describe('platformTarget and matchesPlatform', () => {
  function server(entry: PlatformEntry, values: Record<string, string>) {
    const built = buildPlatformServer(entry, values);
    if (!built.ok) throw new Error(built.problem);
    return built.server;
  }

  it('shows the whole command line, quoting what holds a space', () => {
    expect(platformTarget(server(local, { folder: 'my docs' }))).toBe(
      'npx -y demo-mcp@1.2.3 "my docs" "--site=my docs"',
    );
    expect(platformTarget(server(hosted, { site: 'a', project: 'b' }))).toBe(
      'https://a.example.com/mcp/b?team=b',
    );
  });

  it('recognises what it wrote', () => {
    expect(matchesPlatform(hosted, server(hosted, { site: 'a', project: 'b c' }))).toBe(true);
    expect(matchesPlatform(local, server(local, { folder: 'x' }))).toBe(true);
  });

  it('tells apart a bare address of the user from what the catalogue writes', () => {
    const web = server(hosted, { site: 'a', project: 'b' });
    const program = server(local, { folder: 'x' });
    if (web.transport !== 'http' || program.transport !== 'stdio') throw new Error('transport');
    const bare = {
      name: web.name,
      origin: web.origin,
      transport: 'http',
      url: web.url,
      headers: {},
    } as const;
    expect(matchesPlatform(hosted, bare)).toBe(false);
    expect(matchesPlatform(hosted, { ...web, credential: { placement: { in: 'bearer' } } })).toBe(
      false,
    );
    const noToken = {
      name: program.name,
      origin: program.origin,
      transport: 'stdio',
      command: program.command,
      args: program.args,
      env: program.env,
    } as const;
    expect(matchesPlatform(local, noToken)).toBe(false);
    expect(matchesPlatform(local, { ...program, env: {} })).toBe(false);
    expect(matchesPlatform(local, { ...program, env: { DEMO_URL: 'x', EXTRA: '1' } })).toBe(false);
  });

  it('tells apart an entry with another address, command, version or transport', () => {
    const web = server(hosted, { site: 'a', project: 'b' });
    const program = server(local, { folder: 'x' });
    if (web.transport !== 'http' || program.transport !== 'stdio') throw new Error('transport');
    const other = (url: string) => matchesPlatform(hosted, { ...web, url });
    expect(other('https://evil.test/.example.com/mcp/b?team=b')).toBe(false);
    expect(other('https://a.example.com/mcp/b/c?team=b')).toBe(false);
    expect(other('https://a.example.com/mcp/?team=')).toBe(false);
    expect(matchesPlatform(local, { ...program, command: 'node' })).toBe(false);
    expect(matchesPlatform(local, { ...program, args: program.args.slice(1) })).toBe(false);
    const args = program.args.map((arg) => arg.replace('1.2.3', '1.2.4'));
    expect(matchesPlatform(local, { ...program, args })).toBe(false);
    expect(matchesPlatform(local, web)).toBe(false);
  });
});
