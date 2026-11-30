import { describe, expect, it, vi } from 'vitest';

import { isPrivateAddress, isPrivateHostLiteral } from '../../src/core/private-address';
import { assertFetchableUrl } from '../../src/core/web-research';
import { WebResearchOperations } from '../../src/core/web-research-operations';
import { downloadBytes } from '../../src/infrastructure/plugin-download';
import { assertPublicUrl } from '../../src/infrastructure/plugin-network-guard';
import { egressDecision } from '../../src/sdk/browser-egress-policy';
import { isLocalHost } from '../../src/sdk/browser-tool-url';
import { classifyAddress } from '../../src/sdk/http-address';
import { parseHostRules } from '../../src/sdk/http-host-rules';
import { createHttpTool } from '../../src/sdk/http-tool';
import { approveTarget } from '../../src/sdk/http-tool-target';

import type { WebResearchPort } from '../../src/core/web-research.types';
import type { HttpHostRule, HttpResolver } from '../../src/sdk/http-tool.types';

/** Addresses no guard may treat as a public destination. */
const NOT_PUBLIC: readonly string[] = [
  '0.1.2.3',
  '10.0.0.1',
  '100.64.0.1',
  '100.100.100.200',
  '127.0.0.1',
  '169.254.169.254',
  '172.16.0.1',
  '192.0.0.1',
  '192.0.0.192',
  '192.0.2.5',
  '192.88.99.1',
  '192.168.0.1',
  '198.18.0.1',
  '198.51.100.7',
  '203.0.113.9',
  '224.0.0.1',
  '240.0.0.1',
  '255.255.255.255',
  '::',
  '::1',
  '0:0:0:0:0:0:0:1',
  '::ffff:127.0.0.1',
  '0:0:0:0:0:ffff:7f00:1',
  '::ffff:0:7f00:1',
  '::ffff:0:808:808',
  '::808:808',
  '::10.0.0.1',
  '64:ff9b::a00:1',
  '64:ff9b::6464:64c8',
  '64:ff9b:1::a00:1',
  '64:ff9b:1::808:808',
  '100::1',
  '2001::1',
  '2001:2::1',
  '2001:db8::1',
  '2002:808:808::1',
  '2002:c0a8:101::1',
  '3fff::1',
  '4000::1',
  '5f00::1',
  'fc00::1',
  'fd00:ec2::254',
  'FD00:EC2:0:0:0:0:0:254',
  'fd20:ce::254',
  'FE80::1',
  'fe80::1%eth0',
  'fec0::1',
  'ff02::1',
];

/** Public destinations, which must keep working. */
const PUBLIC_ADDRESSES: readonly string[] = [
  '8.8.8.8',
  '1.1.1.1',
  '93.184.216.34',
  '192.0.1.1',
  '198.20.0.1',
  '2606:4700:4700::1111',
  '2001:4860:4860::8888',
  '::ffff:808:808',
  '64:ff9b::808:808',
];

/** Cloud metadata in every spelling an address can take: no allow rule opens one. */
const METADATA_ADDRESSES: readonly string[] = [
  '169.254.169.254',
  '169.254.170.2',
  '100.100.100.200',
  '192.0.0.192',
  '::ffff:100.100.100.200',
  '::ffff:c000:c0',
  '::6464:64c8',
  '64:ff9b::6464:64c8',
  '64:ff9b::c000:c0',
  '64:ff9b:1::6464:64c8',
  '2002:6464:64c8::1',
  '2002:c000:c0::',
  '::ffff:0:6464:64c8',
  'fd00:ec2::254',
  'fd00:ec2::23',
  'fd20:ce::254',
];

const NOT_PUBLIC_NAMES: readonly string[] = [
  'localhost',
  'LOCALHOST..',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'app.localhost',
  'printer.local',
  'db.internal',
  'box.localdomain',
  'wiki.intranet',
  'nas.lan',
  'router.home.arpa',
  'intranet',
  'metadata',
  'metadata.goog',
  'metadata.google.internal.',
];

const METADATA_NAMES: readonly string[] = [
  'metadata.google.internal',
  'metadata.google.internal.',
  'METADATA.GOOG',
  'metadata.goog..',
];

const urlFor = (host: string): string =>
  host.includes(':') ? `https://[${host.split('%')[0] ?? ''}]/x` : `https://${host}/x`;

const rules = (...raws: string[]): readonly HttpHostRule[] => {
  const parsed = parseHostRules(raws);
  if (typeof parsed === 'string') throw new Error(parsed);
  return parsed;
};

const resolvesTo =
  (address: string): HttpResolver =>
  () =>
    Promise.resolve([{ address, family: address.includes(':') ? 6 : 4 }]);

describe('plugin source guard', () => {
  it.each(NOT_PUBLIC)('refuses a name that resolves to %s', async (address) => {
    const lookup = (): Promise<readonly string[]> => Promise.resolve([address]);
    await expect(assertPublicUrl('https://cdn.example/p.zip', { lookup })).rejects.toMatchObject({
      code: 'invalid-source',
    });
  });

  it('refuses a resolver answer that is not an address', async () => {
    const lookup = (): Promise<readonly string[]> => Promise.resolve(['not-an-address']);
    await expect(assertPublicUrl('https://cdn.example/p.zip', { lookup })).rejects.toMatchObject({
      code: 'invalid-source',
    });
    expect(isPrivateAddress('not-an-address')).toBe(true);
  });

  it.each(NOT_PUBLIC)('refuses the literal %s', (address) => {
    expect(isPrivateHostLiteral(new URL(urlFor(address)))).toBe(true);
  });

  it.each(NOT_PUBLIC_NAMES)('refuses the name %s before resolving it', (name) => {
    expect(isPrivateHostLiteral(new URL(`https://${name}/x`))).toBe(true);
  });

  it.each(PUBLIC_ADDRESSES)('still allows %s', (address) => {
    expect(isPrivateAddress(address)).toBe(false);
    expect(isPrivateHostLiteral(new URL(urlFor(address)))).toBe(false);
  });

  it.each([
    'https://[64:ff9b:1::a00:1]/x',
    'https://[::ffff:0:7f00:1]/x',
    'https://203.0.113.9/x',
    'https://metadata.goog/x',
    'https://nas.lan./x',
  ])('refuses a redirect to %s without requesting it', async (location) => {
    const request = vi.fn<typeof fetch>(() =>
      Promise.resolve(new Response(null, { status: 302, headers: { location } })),
    );
    const lookup = (): Promise<readonly string[]> => Promise.resolve(['93.184.216.34']);
    await expect(
      downloadBytes('https://cdn.example/p.zip', request, { lookup }),
    ).rejects.toMatchObject({ code: 'invalid-source' });
    expect(request).toHaveBeenCalledTimes(1);
  });
});

describe('workspace.web guard', () => {
  it.each(NOT_PUBLIC)('refuses the literal %s', (address) => {
    expect(() => assertFetchableUrl(urlFor(address))).toThrow(/private address/u);
  });

  it.each(NOT_PUBLIC_NAMES)('refuses the name %s', (name) => {
    expect(() => assertFetchableUrl(`http://${name}/`)).toThrow(/private address/u);
  });

  it.each(PUBLIC_ADDRESSES)('still allows %s', (address) => {
    expect(() => assertFetchableUrl(urlFor(address))).not.toThrow();
  });

  it.each(['fetch', 'extract'])(
    'withholds the page when %s was redirected inside the network',
    async (operation) => {
      const port: WebResearchPort = {
        search: () => Promise.reject(new Error('unused')),
        fetch: () =>
          Promise.resolve({
            url: 'https://example.com/',
            finalUrl: 'http://[::ffff:a9fe:a9fe]/latest/meta-data/',
            httpStatus: 200,
            content: 'internal content',
          }),
      };
      await expect(
        new WebResearchOperations(port).run(operation, { url: 'https://example.com/' }),
      ).rejects.toThrow(/private address/u);
    },
  );
});

describe('browser guard', () => {
  it.each(NOT_PUBLIC)('refuses a name that resolves to %s', async (address) => {
    const decision = await egressDecision({ host: 'public.example.com', port: 443 }, [], () =>
      Promise.resolve([address]),
    );
    expect(decision).toHaveProperty('refused');
  });

  it.each(NOT_PUBLIC_NAMES)('treats %s as local', (name) => {
    expect(isLocalHost(name)).toBe(true);
  });

  it('keeps a public IPv6 literal behind the allow list, as before', () => {
    expect(isLocalHost('2606:4700::1111')).toBe(true);
  });

  it.each(METADATA_ADDRESSES)('never opens %s, listed or not', async (address) => {
    expect(classifyAddress(address)).toBe('blocked');
    const decision = await egressDecision(
      { host: 'listed.example.com', port: 80 },
      ['listed.example.com'],
      () => Promise.resolve([address]),
    );
    expect(decision).toMatchObject({ refused: expect.stringContaining('no setting can open') });
  });

  it.each(METADATA_NAMES)('never opens the name %s, listed or not', async (name) => {
    const resolve = vi.fn(() => Promise.resolve(['93.184.216.34']));
    const decision = await egressDecision({ host: name, port: 80 }, [name], resolve);
    expect(decision).toMatchObject({ refused: expect.stringContaining('no setting can open') });
    expect(resolve).not.toHaveBeenCalled();
  });

  it('still lets the user list a private or reserved address of their own', async () => {
    for (const address of ['10.0.0.5', '192.0.2.5', '2001:db8::1', '2002:c0a8:101::1', '::1']) {
      const decision = await egressDecision(
        { host: 'mine.example.com', port: 80 },
        ['mine.example.com'],
        () => Promise.resolve([address]),
      );
      expect(decision).toEqual({ address });
    }
  });
});

describe('http.request guard', () => {
  const list = rules('api.example.com');

  it.each(NOT_PUBLIC)('refuses a public name that resolves to %s', async (address) => {
    await expect(
      approveTarget(new URL('https://api.example.com/'), list, resolvesTo(address)),
    ).rejects.toThrow(/resolves to/u);
  });

  it.each(METADATA_ADDRESSES)('refuses %s even for a local name', async (address) => {
    await expect(
      approveTarget(new URL('https://claw.local/'), rules('claw.local'), resolvesTo(address)),
    ).rejects.toThrow(/never reachable/u);
  });

  it.each(METADATA_NAMES)('refuses the listed metadata name %s', async (name) => {
    const resolve = vi.fn(resolvesTo('93.184.216.34'));
    const bare = name.replace(/\.+$/u, '').toLowerCase();
    const url = new URL(`http://${name}/`);
    await expect(approveTarget(url, rules(bare, url.hostname), resolve)).rejects.toThrow(
      /never reachable/u,
    );
    expect(resolve).not.toHaveBeenCalled();
  });

  it('refuses a redirect to a listed name that resolves to a reserved address', async () => {
    const sent: string[] = [];
    const tool = createHttpTool({
      rules: rules('api.example.com', 'next.example.com'),
      resolve: (host) =>
        resolvesTo(host === 'api.example.com' ? '93.184.216.34' : '64:ff9b:1::a00:1')(host),
      send: (request) => {
        sent.push(request.target.url.hostname);
        return Promise.resolve({
          status: 302,
          statusText: 'Found',
          headers: { location: 'https://next.example.com/internal' },
          body: Buffer.alloc(0),
          cut: false,
        });
      },
    });
    const result = await tool.execute({ method: 'GET', url: 'https://api.example.com/' });
    expect(result).toMatchObject({ ok: false, error: expect.stringContaining('Redirect refused') });
    expect(sent).toEqual(['api.example.com']);
  });

  it('keeps the listed loopback allowance', async () => {
    const target = await approveTarget(
      new URL('http://127.0.0.1:4310/'),
      rules('127.0.0.1:4310'),
      resolvesTo('93.184.216.34'),
    );
    expect(target.address.address).toBe('127.0.0.1');
  });
});
