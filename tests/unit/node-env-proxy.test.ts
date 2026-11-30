/**
 * Which way a pinned request goes under Node's environment proxy. The real
 * processes are in `env-proxy-rebinding.test.ts`; here are the spellings they
 * cannot reach on loopback, and the settings Windows cannot express.
 */
import http from 'node:http';

import { describe, expect, it } from 'vitest';

import {
  envProxyRoute,
  noProxyListBypasses,
  proxyFailure,
  runtimeProxyEnvironment,
} from '../../src/sdk/node-env-proxy';

const PROXY = 'http://proxy.corp:3128';

describe('noProxyListBypasses', () => {
  it.each([
    ['2001:db8::7', '2001:db8::7', 443],
    ['[2001:db8::7]', '2001:db8::7', 443],
    ['[2001:DB8:0:0::7]', '2001:db8::7', 443],
    ['2001:db8:0::7', '2001:db8::7', 443],
    ['[2001:db8::7]:443', '2001:db8::7', 443],
    ['2001:db8::7:443', '2001:db8::7', 443],
    ['10.1.2.3', '10.1.2.3', 80],
    ['10.1.2.3:8080', '10.1.2.3', 8080],
    ['10.1.2.1-10.1.2.9', '10.1.2.3', 80],
    [' 10.1.2.1 - 10.1.2.9 ', '10.1.2.3', 80],
    ['a.example,\n  EXAMPLE.com  ', 'api.example.com', 443],
    ['example.com:443', 'api.example.com', 443],
    ['.example.com.', 'example.com', 443],
    ['*.example.com', 'example.com', 443],
    ['x, *', 'anything.test', 1],
  ])('reads "%s" as covering %s', (list, host, port) => {
    expect(noProxyListBypasses(list, host, port)).toBe(true);
  });

  it.each([
    ['', 'api.example.com', 443],
    [' , ,', 'api.example.com', 443],
    ['.', 'api.example.com', 443],
    ['ample.com', 'example.com', 443],
    ['api.example.com', 'example.com', 443],
    ['example.com:8443', 'example.com', 443],
    ['[2001:db8::7]:8443', '2001:db8::7', 443],
    ['2001:db8::8', '2001:db8::7', 443],
    ['10.1.2.4-10.1.2.9', '10.1.2.3', 80],
    ['10.1.2.1-example', '10.1.2.3', 80],
    ['10.0.0.0/8', '10.1.2.3', 80],
    ['*example.com', 'api.example.com', 443],
  ])('does not read "%s" as covering %s', (list, host, port) => {
    expect(noProxyListBypasses(list, host, port)).toBe(false);
  });

  it('reads a very long list in time proportional to it', () => {
    const list = `${'a '.repeat(100_000)},${'.'.repeat(100_000)}x,${':'.repeat(100_000)}`;
    const started = performance.now();
    expect(noProxyListBypasses(list, 'example.com', 443)).toBe(false);
    expect(performance.now() - started).toBeLessThan(1_000);
  });
});

describe('envProxyRoute', () => {
  const secure = new URL('https://api.example.com/x');
  const plain = new URL('http://api.example.com/x');

  it.each([
    ['the lower-case variable', secure, { https_proxy: PROXY }],
    ['the upper-case variable', secure, { HTTPS_PROXY: PROXY }],
    ['the http one for http', plain, { HTTP_PROXY: PROXY }],
    ['an https proxy', secure, { HTTPS_PROXY: 'https://proxy.corp:443' }],
    ['a list for another host', secure, { HTTPS_PROXY: PROXY, NO_PROXY: 'example.org' }],
  ])('sends through the proxy named by %s', (_why, url, environment) => {
    expect(envProxyRoute(url, environment)).toBe(Object.values(environment)[0]);
  });

  it.each([
    ['Node has its proxy off', secure, undefined],
    ['no variable is set', secure, {}],
    ['only HTTP_PROXY is set for https', secure, { HTTP_PROXY: PROXY }],
    ['only HTTPS_PROXY is set for http', plain, { HTTPS_PROXY: PROXY }],
    ['the lower-case variable is empty', secure, { https_proxy: '', HTTPS_PROXY: PROXY }],
    ['it is empty alone', secure, { https_proxy: '' }],
    ['the proxy has no scheme', secure, { HTTPS_PROXY: 'proxy.corp:3128' }],
    ['the scheme is in upper case', secure, { HTTPS_PROXY: 'HTTP://proxy.corp:3128' }],
    ['it is a SOCKS proxy', secure, { HTTPS_PROXY: 'socks5://proxy.corp:1080' }],
    ['it holds a line break', secure, { HTTPS_PROXY: `${PROXY}\r\nx: y` }],
    ['it is not a URL', secure, { HTTPS_PROXY: 'http://' }],
    [
      'either NO_PROXY spelling covers the host',
      secure,
      {
        HTTPS_PROXY: PROXY,
        no_proxy: 'other.test',
        NO_PROXY: 'example.com',
      },
    ],
    [
      'the default port is the one listed',
      secure,
      {
        HTTPS_PROXY: PROXY,
        NO_PROXY: 'api.example.com:443',
      },
    ],
    [
      'the URL has a trailing dot',
      new URL('https://api.example.com./x'),
      {
        HTTPS_PROXY: PROXY,
        NO_PROXY: 'api.example.com',
      },
    ],
    ['the URL is not http', new URL('ftp://api.example.com/x'), { HTTP_PROXY: PROXY }],
  ])('connects directly when %s', (_why, url, environment) => {
    expect(envProxyRoute(url, environment)).toBeUndefined();
  });

  it.each([
    'localhost',
    'LOCALHOST.',
    'app.localhost',
    '127.0.0.1',
    '127.8.8.8',
    '[::1]',
    '[::ffff:127.0.0.1]',
  ])('never sends %s to a proxy', (host) => {
    expect(envProxyRoute(new URL(`http://${host}/x`), { HTTP_PROXY: PROXY })).toBeUndefined();
  });
});

describe('runtimeProxyEnvironment', () => {
  const transport = (options: unknown): typeof http =>
    ({ globalAgent: { options } }) as unknown as typeof http;

  it("takes the runtime's own answer", () => {
    const variables = { HTTP_PROXY: PROXY };
    expect(runtimeProxyEnvironment(transport({ proxyEnv: variables }))).toBe(variables);
  });

  it.each([{}, { proxyEnv: undefined }, { proxyEnv: null }, { proxyEnv: 'yes' }, undefined])(
    'reads %j as off',
    (options) => {
      expect(runtimeProxyEnvironment(transport(options))).toBeUndefined();
    },
  );

  it('reads this test process, which has no environment proxy, as off', () => {
    expect(runtimeProxyEnvironment(http)).toBeUndefined();
  });
});

describe('proxyFailure', () => {
  const tunnel = (statusCode: unknown): Error =>
    Object.assign(new Error('Failed to establish tunnel via http://u:p@proxy'), {
      code: 'ERR_PROXY_TUNNEL',
      statusCode,
    });

  it.each([
    [407, 'The proxy did not open a tunnel (HTTP 407)'],
    [Number.NaN, 'The proxy did not open a tunnel'],
    [undefined, 'The proxy did not open a tunnel'],
  ])('names no URL for a tunnel refused with %s', (statusCode, message) => {
    expect(proxyFailure(tunnel(statusCode))).toMatchObject({ message, code: 'ERR_PROXY_TUNNEL' });
  });

  it('leaves any other failure as it was', () => {
    const refused = Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' });
    expect(proxyFailure(refused)).toBe(refused);
  });
});
