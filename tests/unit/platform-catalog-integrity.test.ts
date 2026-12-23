import { describe, expect, it } from 'vitest';

import { findPlatform, PLATFORM_CATALOG } from '../../src/core/platforms/platform-catalog';
import { buildPlatformServer } from '../../src/core/platforms/platform-server';
import { findStagedSecret } from '../../src/core/staged-secret-scan';

import type { PlatformEntry } from '../../src/core/platforms/platform-catalog.types';

const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;
const PLACEHOLDER = /\{([^{}]*)\}/gu;
/** `name@1.2.3`, `name==1.2.3`, `image:1.2.3` or an image digest. Never a range or `latest`. */
const EXACT_PACKAGE =
  /^@?[\w.-]+(?:[/:][\w.-]+)*(?:\[[\w,-]+\])?(?:@|==|:)v?\d+(?:[.-][0-9A-Za-z]+)+(?:[-+.][0-9A-Za-z.-]+)?$/u;
const LOOPBACK = /^http:\/\/(?:127\.0\.0\.1|localhost):\d{4,5}(?:[/?#][^{}]*)?$/u;
const EXACT_DIGEST = /@sha256:[0-9a-f]{64}$/u;

function templates(entry: PlatformEntry): string[] {
  const { transport } = entry;
  return transport.kind === 'http'
    ? [transport.url]
    : [...transport.args, ...Object.values(transport.env ?? {})];
}

function isHttps(address: string): boolean {
  return URL.canParse(address) && new URL(address).protocol === 'https:';
}

function isRealDate(day: string): boolean {
  const parsed = new Date(`${day}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === day;
}

function placeholderProblems(entry: PlatformEntry): string[] {
  const used = new Set(
    templates(entry).flatMap((text) => [...text.matchAll(PLACEHOLDER)].map((match) => match[1])),
  );
  const declared = (entry.inputs ?? []).map((input) => input.id);
  return [
    ...[...used]
      .filter((id) => !declared.includes(id ?? ''))
      .map((id) => `undeclared {${String(id)}}`),
    ...declared.filter((id) => !used.has(id)).map((id) => `unused input ${id}`),
    ...(new Set(declared).size === declared.length ? [] : ['repeated input']),
  ];
}

function patternProblems(entry: PlatformEntry): string[] {
  return (entry.inputs ?? []).flatMap((input) => {
    let pattern: RegExp;
    try {
      pattern = new RegExp(input.pattern, 'u');
    } catch {
      return [`pattern of ${input.id} does not compile`];
    }
    const sample = input.placeholder ?? 'sample';
    const loose =
      !input.pattern.startsWith('^') ||
      !input.pattern.endsWith('$') ||
      pattern.test(`\u0000${sample}`) ||
      pattern.test(`${sample}\u0000`);
    return [
      ...(loose ? [`pattern of ${input.id} is not anchored`] : []),
      ...(input.placeholder !== undefined && !pattern.test(input.placeholder)
        ? [`placeholder of ${input.id} does not match its own pattern`]
        : []),
    ];
  });
}

/** A fixed address on this computer has no input to fill and nothing to sign in to. */
function loopbackProblems(entry: PlatformEntry): string[] {
  return [
    ...(entry.signIn.kind === 'none' ? [] : ['loopback address with a sign-in']),
    ...((entry.inputs ?? []).length === 0 && !templates(entry).join('').includes('{')
      ? []
      : ['loopback address with an input']),
  ];
}

function signInProblems({ signIn }: PlatformEntry): string[] {
  if (signIn.kind !== 'oauth') return [];
  return [
    ...(signIn.needsClientId || signIn.clientSecret === undefined
      ? []
      : ['client secret without a client id']),
    ...(signIn.needsClientId || signIn.endpoints === undefined
      ? []
      : ['endpoints without a client id']),
    ...(signIn.endpoints?.authorization === signIn.endpoints?.token &&
    signIn.endpoints !== undefined
      ? ['same address for both endpoints']
      : []),
  ];
}

function transportProblems(entry: PlatformEntry): string[] {
  const { transport } = entry;
  if (transport.kind === 'http') {
    // A program on this computer has one fixed address, with no value in the host or the port.
    if (LOOPBACK.test(transport.url)) return loopbackProblems(entry);
    const host = /^https:\/\/([^/?#]+)/u.exec(transport.url)?.[1];
    if (host === undefined) return ['address is not https'];
    // A value followed by a short ending, such as `{site}.com`, could name any site.
    const ending = /\}([^{}]*)$/u.exec(host)?.[1] ?? '.fixed.host';
    return ending === '' || ending.split('.').length > 2 ? [] : ['host ending is too open'];
  }
  const packages = transport.args.filter(
    (arg) => EXACT_PACKAGE.test(arg) || EXACT_DIGEST.test(arg),
  );
  const floating = transport.args.some((arg) => /(?:@|:|==)(?:latest|next|main)$/u.test(arg));
  return [
    ...(packages.length === 0 ? ['no exact package version'] : []),
    ...(floating ? ['floating package version'] : []),
  ];
}

function buildProblems(entry: PlatformEntry): string[] {
  const inputs = entry.inputs ?? [];
  if (inputs.some((input) => input.placeholder === undefined)) return [];
  const values = Object.fromEntries(inputs.map((input) => [input.id, input.placeholder ?? '']));
  const built = buildPlatformServer(entry, values, { clientId: 'client-1', username: 'dev' });
  return built.ok ? [] : [`does not build: ${built.problem}`];
}

function entryProblems(entry: PlatformEntry): string[] {
  const text = JSON.stringify(entry, null, 1).replace(/^/gmu, '+');
  const addresses = [
    entry.docsUrl,
    ...(entry.signIn.kind === 'token' ? [entry.signIn.createUrl] : []),
    ...(entry.signIn.kind === 'oauth' && entry.signIn.endpoints !== undefined
      ? [entry.signIn.endpoints.authorization, entry.signIn.endpoints.token]
      : []),
  ];
  return [
    ...(ID.test(entry.id) && entry.id.length <= 64 ? [] : ['bad id']),
    ...(entry.name.trim() === '' ? ['no name'] : []),
    ...(entry.summary.length > 0 && entry.summary.length <= 120 ? [] : ['bad summary length']),
    ...addresses.filter((address) => !isHttps(address)).map((address) => `not https: ${address}`),
    ...(isRealDate(entry.checkedOn) ? [] : ['bad date']),
    ...(findStagedSecret(text) === undefined ? [] : ['secret-shaped text']),
    ...placeholderProblems(entry),
    ...patternProblems(entry),
    ...transportProblems(entry),
    ...signInProblems(entry),
    ...buildProblems(entry),
  ].map((problem) => `${entry.id}: ${problem}`);
}

const good: PlatformEntry = {
  id: 'demo',
  name: 'Demo',
  category: 'developer-tools',
  summary: 'A demo.',
  publisher: 'vendor',
  transport: { kind: 'http', url: 'https://{site}.example.com/mcp' },
  signIn: { kind: 'none' },
  inputs: [{ id: 'site', label: 'Site', placeholder: 'acme', pattern: '^[a-z]+$' }],
  docsUrl: 'https://example.com/docs',
  checkedOn: '2026-12-23',
};

function program(...args: string[]): PlatformEntry {
  return { ...good, inputs: [], transport: { kind: 'stdio', command: 'npx', args } };
}

describe('the platform catalogue', () => {
  it('holds only complete, checkable rows', () => {
    expect(PLATFORM_CATALOG.flatMap(entryProblems)).toEqual([]);
  });

  it('gives every platform its own id', () => {
    const ids = PLATFORM_CATALOG.map((entry) => entry.id);
    expect(ids.filter((id, index) => ids.indexOf(id) !== index)).toEqual([]);
  });

  it('lists a fixed address on this computer only with no sign-in and no input', () => {
    const local = PLATFORM_CATALOG.filter(
      (entry) => entry.transport.kind === 'http' && entry.transport.url.startsWith('http://'),
    );
    expect(local.map((entry) => entry.id)).toEqual(
      expect.arrayContaining(['figma-desktop', 'sketch']),
    );
    for (const entry of local) {
      expect(entry.signIn.kind).toBe('none');
      expect(entry.inputs ?? []).toEqual([]);
    }
  });

  it('never lists one server address under two ids', () => {
    const addresses = PLATFORM_CATALOG.flatMap((entry) =>
      entry.transport.kind === 'http' && !entry.transport.url.includes('{')
        ? [`${entry.transport.url} ${entry.signIn.kind}`]
        : [],
    );
    expect(addresses.filter((url, index) => addresses.indexOf(url) !== index)).toEqual([]);
  });

  it('gives the Google and Microsoft servers their own sign-in addresses', () => {
    for (const id of ['gmail', 'google-drive', 'google-contacts', 'microsoft-365']) {
      const { signIn } = findPlatform(id) ?? {};
      expect(
        signIn?.kind === 'oauth' && signIn.needsClientId && signIn.endpoints !== undefined,
      ).toBe(true);
    }
    const gmail = findPlatform('gmail')?.signIn;
    expect(gmail?.kind === 'oauth' ? gmail.clientSecret : undefined).toBe('required');
  });

  it('puts the right header on the token rows', () => {
    expect(findPlatform('elastic')?.signIn).toMatchObject({
      placement: { in: 'header', name: 'Authorization', prefix: 'ApiKey ' },
    });
    expect(findPlatform('freshdesk')?.signIn).toMatchObject({
      placement: { in: 'header', name: 'Authorization' },
    });
    expect(findPlatform('jenkins')?.signIn).toMatchObject({ placement: { in: 'basic' } });
  });

  it('finds a platform by id only', () => {
    expect(findPlatform('no-such-platform')).toBeUndefined();
    for (const entry of PLATFORM_CATALOG) expect(findPlatform(entry.id)).toBe(entry);
  });
});

describe('the checks themselves', () => {
  it('accept a good row', () => {
    expect(entryProblems(good)).toEqual([]);
    for (const name of ['pkg@1.2.3', '@scope/pkg@0.4.0-beta.1', 'pkg==2025.10.1']) {
      expect(entryProblems(program('-y', name))).toEqual([]);
    }
    expect(entryProblems(program('run', 'ghcr.io/owner/image:1.6.2'))).toEqual([]);
  });

  it.each([
    ['bad id', { ...good, id: 'Demo Site' }],
    ['bad date', { ...good, checkedOn: '2026-02-30' }],
    ['not https: http://example.com', { ...good, docsUrl: 'http://example.com' }],
    [
      'undeclared {team}',
      { ...good, transport: { kind: 'http', url: 'https://{site}.example.com/{team}' } },
    ],
    [
      'host ending is too open',
      { ...good, transport: { kind: 'http', url: 'https://{site}.com/' } },
    ],
    [
      'address is not https',
      { ...good, transport: { kind: 'http', url: 'http://{site}.example.com' } },
    ],
    [
      'loopback address with a sign-in',
      {
        ...good,
        inputs: [],
        transport: { kind: 'http', url: 'http://127.0.0.1:3845/mcp' },
        signIn: { kind: 'oauth', needsClientId: false },
      },
    ],
    [
      'loopback address with an input',
      { ...good, transport: { kind: 'http', url: 'http://localhost:3845/mcp' } },
    ],
    [
      'client secret without a client id',
      { ...good, signIn: { kind: 'oauth', needsClientId: false, clientSecret: 'required' } },
    ],
    [
      'endpoints without a client id',
      {
        ...good,
        signIn: {
          kind: 'oauth',
          needsClientId: false,
          endpoints: { authorization: 'https://a.example.com/a', token: 'https://a.example.com/t' },
        },
      },
    ],
    ['no exact package version', program('-y', 'pkg@^1.2.3')],
    ['floating package version', program('-y', 'pkg@latest')],
  ] satisfies [string, PlatformEntry][])('report "%s"', (problem, entry) => {
    expect(entryProblems(entry).some((found) => found.endsWith(`: ${problem}`))).toBe(true);
  });

  it.each(['[a-z]+', '^acme|other$', '^(acme$'])('report the pattern %s', (pattern) => {
    const entry = {
      ...good,
      inputs: [{ id: 'site', label: 'Site', placeholder: 'acme', pattern }],
    };
    expect(entryProblems(entry).join(' ')).toMatch(/not anchored|does not compile/u);
  });
});
