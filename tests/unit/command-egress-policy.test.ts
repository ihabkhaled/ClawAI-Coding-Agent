import { describe, expect, it, vi } from 'vitest';

import {
  commandEgressDecision,
  parseCommandEgressRules,
} from '../../src/sdk/command-egress-policy';

const PUBLIC = '93.184.216.34';

function rules(allowedHosts: readonly string[], deniedHosts: readonly string[] = []) {
  return parseCommandEgressRules({
    mode: 'auto',
    dockerImage: '',
    allowNetwork: true,
    allowedHosts,
    deniedHosts,
  });
}

async function decide(
  host: string,
  parsed: ReturnType<typeof rules>,
  port = 443,
  addresses: readonly string[] = [PUBLIC],
): Promise<string> {
  const decision = await commandEgressDecision({ host, port }, parsed, () =>
    Promise.resolve(addresses),
  );
  return 'refused' in decision ? `refused: ${decision.refused}` : decision.address;
}

describe('allowed hosts', () => {
  it('admits a listed name and a listed wildcard, on the web ports only', async () => {
    const parsed = rules(['registry.npmjs.org', '*.example.com']);
    expect(await decide('registry.npmjs.org', parsed)).toBe(PUBLIC);
    expect(await decide('REGISTRY.npmjs.org.', parsed, 80)).toBe(PUBLIC);
    expect(await decide('cdn.example.com', parsed)).toBe(PUBLIC);
    expect(await decide('registry.npmjs.org', parsed, 22)).toContain('not one of the allowed');
  });

  it('refuses everything else, look-alikes included, without resolving the name', async () => {
    const resolve = vi.fn(() => Promise.resolve([PUBLIC]));
    const parsed = rules(['example.com']);
    for (const host of ['evil.test', 'notexample.com', 'example.com.evil.net', 'sub.example.com']) {
      const decision = await commandEgressDecision({ host, port: 443 }, parsed, resolve);
      expect(decision, host).toHaveProperty('refused');
    }
    expect(resolve).not.toHaveBeenCalled();
  });

  it('admits another port only when the rule names it', async () => {
    const parsed = rules(['git.example.com:8443']);
    expect(await decide('git.example.com', parsed, 8443)).toBe(PUBLIC);
    expect(await decide('git.example.com', parsed)).toContain('refused');
  });

  it('treats * and an empty list with a denial as any public host', async () => {
    expect(await decide('anything.example', rules(['*']))).toBe(PUBLIC);
    expect(await decide('anything.example', rules([], ['bad.example']))).toBe(PUBLIC);
  });
});

describe('denied hosts', () => {
  it('win over an allow rule, and cover subdomains and every port', async () => {
    const parsed = rules(['*', 'bad.example:9000'], ['bad.example']);
    expect(await decide('bad.example', parsed)).toContain('denied');
    expect(await decide('a.b.bad.example', parsed)).toContain('denied');
    expect(await decide('bad.example', parsed, 9000)).toContain('denied');
    expect(await decide('notbad.example', parsed)).toBe(PUBLIC);
  });

  it('refuse a name that resolves to a denied address', async () => {
    expect(await decide('ok.example', rules(['*'], [PUBLIC]))).toContain('denied');
  });

  it('refuse everything for *', async () => {
    expect(await decide('ok.example', rules(['ok.example'], ['*']))).toContain('denied');
  });
});

describe('private and metadata addresses', () => {
  it.each([
    '127.0.0.1',
    '10.0.0.5',
    '192.168.1.1',
    '169.254.169.254',
    '[::1]',
    '[::ffff:127.0.0.1]',
    'localhost',
    'metadata.google.internal',
  ])('%s is refused even when it is listed', async (host) => {
    expect(await decide(host, rules([host, '*']))).toContain('no rule can open');
  });

  it('refuses a listed public name that resolves inside the network, on any answer', async () => {
    const parsed = rules(['rebind.example']);
    expect(await decide('rebind.example', parsed, 443, ['127.0.0.1'])).toContain('refused');
    expect(await decide('rebind.example', parsed, 443, [PUBLIC, '10.0.0.1'])).toContain('refused');
  });

  it('says a name did not resolve instead of calling it private', async () => {
    expect(await decide('gone.example', rules(['*']), 443, [])).toContain('did not resolve');
  });
});

describe('unusable rules', () => {
  it.each([
    [['https://example.com/x'], []],
    [['*.com'], []],
    [['example.com'], ['']],
    [['example.com'], ['bad host']],
  ])('%j with denials %j refuse every connection', async (allowed, denied) => {
    const parsed = rules(allowed, denied);
    expect(typeof parsed).toBe('string');
    expect(await decide('example.com', parsed)).toContain('not usable');
  });

  it('refuse everything while the network is off', () => {
    expect(
      parseCommandEgressRules({
        mode: 'auto',
        dockerImage: '',
        allowNetwork: false,
        allowedHosts: ['example.com'],
      }),
    ).toBe('The sandbox has no network.');
  });
});
