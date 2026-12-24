import assert from 'node:assert/strict';
import test from 'node:test';

import {
  classifyInitialize,
  classifyNetworkError,
  combine,
  decideEndpoint,
  decideHttp,
  decidePackage,
  decideTemplate,
  isLocalUrl,
  isValidMetadata,
  metadataUrls,
  packageOf,
  packageUrl,
  parseRpcBody,
  shouldRetry,
  templateCheck,
} from '../../scripts/labs/platform-probe.mjs';

const rpcResult = JSON.stringify({ jsonrpc: '2.0', id: 1, result: { protocolVersion: 'x' } });

test('network errors are sorted into dns, timeout and other', () => {
  assert.equal(classifyNetworkError({ cause: { code: 'ENOTFOUND' } }), 'dns');
  assert.equal(classifyNetworkError({ name: 'TimeoutError' }), 'timeout');
  assert.equal(classifyNetworkError({ name: 'AbortError' }), 'timeout');
  assert.equal(classifyNetworkError({ cause: { code: 'ECONNREFUSED' } }), 'other');
});

test('a body is read as plain JSON or as an event stream', () => {
  assert.equal(parseRpcBody(rpcResult).jsonrpc, '2.0');
  assert.equal(parseRpcBody(`event: message\ndata: ${rpcResult}\n\n`).jsonrpc, '2.0');
  assert.equal(parseRpcBody('<html>'), undefined);
});

test('200 with an MCP result is ok, 200 with a web page is unclear', () => {
  assert.deepEqual(classifyInitialize({ status: 200, body: rpcResult }), {
    verdict: 'ok',
    reason: 'mcp-result',
  });
  assert.equal(classifyInitialize({ status: 200, body: '<html>' }).verdict, 'unclear');
  const err = JSON.stringify({ jsonrpc: '2.0', id: 1, error: { code: -32600, message: 'x' } });
  assert.equal(classifyInitialize({ status: 200, body: err }).reason, 'mcp-error-reply');
});

test('401 or 403 with a challenge header or metadata in the body is ok', () => {
  const headers = { 'www-authenticate': 'Bearer resource_metadata="https://x/.well-known/y"' };
  assert.equal(classifyInitialize({ status: 401, headers }).reason, 'auth-challenge');
  assert.equal(classifyInitialize({ status: 403, headers }).verdict, 'ok');
  const body = JSON.stringify({ resource_metadata: 'https://x' });
  assert.equal(classifyInitialize({ status: 401, body }).reason, 'auth-metadata-in-body');
  assert.equal(classifyInitialize({ status: 401, body: '{}' }).verdict, 'unclear');
});

test('only timeouts, blocks and failing servers are retried', () => {
  assert.equal(shouldRetry({ error: 'timeout' }), true);
  assert.equal(shouldRetry({ error: 'dns' }), false);
  assert.equal(shouldRetry({ status: 429 }), true);
  assert.equal(shouldRetry({ status: 503 }), true);
  assert.equal(shouldRetry({ status: 403, headers: {} }), true);
  assert.equal(shouldRetry({ status: 403, headers: { 'www-authenticate': 'Bearer' } }), false);
  assert.equal(shouldRetry({ status: 404 }), false);
  assert.equal(shouldRetry({ status: 200 }), false);
});

test('metadata counts only with an issuer, an endpoint or a resource', () => {
  assert.equal(isValidMetadata({ status: 200, body: '{"issuer":"https://a"}' }), true);
  assert.equal(
    isValidMetadata({ status: 200, body: '{"authorization_endpoint":"https://a"}' }),
    true,
  );
  assert.equal(
    isValidMetadata({ status: 200, body: '{"authorization_servers":["https://a"]}' }),
    true,
  );
  assert.equal(isValidMetadata({ status: 200, body: '{}' }), false);
  assert.equal(isValidMetadata({ status: 404, body: '{"issuer":"x"}' }), false);
  assert.equal(isValidMetadata({ status: 200, body: '<html>' }), false);
  assert.equal(isValidMetadata(undefined), false);
});

test('metadata addresses include the server path first', () => {
  assert.deepEqual(metadataUrls('https://a.test/mcp/'), [
    'https://a.test/.well-known/oauth-protected-resource/mcp',
    'https://a.test/.well-known/oauth-protected-resource',
    'https://a.test/.well-known/oauth-authorization-server',
    'https://a.test/.well-known/openid-configuration',
  ]);
  assert.equal(metadataUrls('https://a.test/').length, 3);
});

test('http verdicts: ok, ok by metadata, dead, unconfirmed', () => {
  assert.equal(decideHttp({ initial: { status: 200, body: rpcResult } }).verdict, 'ok');
  const via = decideHttp({
    initial: { status: 404, body: '' },
    metadata: [{ status: 200, body: '{"issuer":"x"}' }],
  });
  assert.deepEqual(via, { verdict: 'ok', reason: 'public-metadata' });
  assert.equal(
    decideHttp({ initial: { status: 404 }, metadata: [{ status: 404 }] }).verdict,
    'dead',
  );
  assert.equal(decideHttp({ initial: { status: 410 } }).verdict, 'dead');
  assert.equal(decideHttp({ initial: { error: 'dns' } }).verdict, 'dead');
  assert.equal(decideHttp({ initial: { error: 'timeout' } }).verdict, 'unconfirmed');
  assert.equal(decideHttp({ initial: { status: 429 } }).verdict, 'unconfirmed');
  assert.equal(decideHttp({ initial: { status: 403, headers: {} } }).verdict, 'unconfirmed');
  assert.equal(decideHttp({ initial: { status: 405 } }).verdict, 'unconfirmed');
});

test('template addresses: host typed by the user, filled path, tenant host', () => {
  assert.equal(templateCheck('https://a.test/mcp', {}).isTemplate, false);
  const hostOnly = templateCheck('https://{host}/api/v4/mcp', {});
  assert.equal(hostOnly.hostOnlyPlaceholder, true);
  const path = templateCheck('https://a.test/{org}/mcp', { org: 'my org' });
  assert.equal(path.checkUrl, 'https://a.test/my%20org/mcp');
  const tenant = templateCheck('https://{site}.b.test/mcp', { site: 'acme' });
  assert.equal(tenant.checkUrl, 'https://acme.b.test/mcp');
  assert.equal(tenant.parentUrl, 'https://b.test/');
  assert.equal(decideTemplate({ hostOnlyPlaceholder: true }).verdict, 'template');
  assert.equal(decideTemplate({ initial: { status: 404 } }).verdict, 'template');
  assert.equal(
    decideTemplate({ initial: { error: 'dns' }, parent: { status: 200 } }).verdict,
    'template',
  );
  assert.equal(decideTemplate({ initial: { error: 'dns' } }).verdict, 'unconfirmed');
  assert.equal(decideTemplate({ initial: { error: 'timeout' } }).verdict, 'unconfirmed');
});

test('sign-in endpoints must answer, 404 and 410 are dead, 5xx is unconfirmed', () => {
  assert.equal(decideEndpoint({ status: 400 }).verdict, 'ok');
  assert.equal(decideEndpoint({ status: 405 }).verdict, 'ok');
  assert.equal(decideEndpoint({ status: 404 }).verdict, 'dead');
  assert.equal(decideEndpoint({ status: 410 }).verdict, 'dead');
  assert.equal(decideEndpoint({ status: 502 }).verdict, 'unconfirmed');
  assert.equal(decideEndpoint({ error: 'dns' }).verdict, 'dead');
  assert.equal(decideEndpoint({ error: 'timeout' }).verdict, 'unconfirmed');
});

test('packages: name and version are read from the command', () => {
  const npx = (args) => ({ command: 'npx', args });
  assert.deepEqual(packageOf(npx(['-y', '@scope/pkg@1.2.3', 'mcp'])), {
    kind: 'npm',
    name: '@scope/pkg',
    version: '1.2.3',
  });
  assert.deepEqual(packageOf(npx(['-y', 'plain@2.0.0'])), {
    kind: 'npm',
    name: 'plain',
    version: '2.0.0',
  });
  assert.deepEqual(packageOf({ command: 'uvx', args: ['tool@0.3.0', 'start'] }), {
    kind: 'pypi',
    name: 'tool',
    version: '0.3.0',
  });
  assert.equal(packageOf({ command: 'docker', args: ['run', 'x:1'] }).kind, 'docker');
  assert.equal(packageOf(npx(['-y', 'unpinned'])).version, undefined);
});

test('package addresses and verdicts', () => {
  assert.equal(
    packageUrl({ kind: 'npm', name: '@scope/pkg', version: '1.2.3' }),
    'https://registry.npmjs.org/@scope%2Fpkg/1.2.3',
  );
  assert.equal(
    packageUrl({ kind: 'npm', name: 'plain', version: '2.0.0' }),
    'https://registry.npmjs.org/plain/2.0.0',
  );
  assert.equal(
    packageUrl({ kind: 'pypi', name: 'tool', version: '0.3.0' }),
    'https://pypi.org/pypi/tool/0.3.0/json',
  );
  const pkg = { kind: 'npm', name: 'p', version: '1.0.0' };
  assert.equal(decidePackage(pkg, { status: 200 }).verdict, 'ok');
  assert.equal(decidePackage(pkg, { status: 404 }).verdict, 'dead');
  assert.equal(decidePackage(pkg, { status: 503 }).verdict, 'unconfirmed');
  assert.equal(decidePackage(pkg, { error: 'timeout' }).verdict, 'unconfirmed');
  assert.equal(decidePackage({ kind: 'npm', name: 'p' }, {}).verdict, 'unconfirmed');
  assert.equal(
    decidePackage({ kind: 'docker', note: 'Docker image, not checked' }, {}).verdict,
    'skipped',
  );
});

test('combine keeps the worst verdict of an entry', () => {
  assert.equal(
    combine([
      { verdict: 'ok', reason: 'a' },
      { verdict: 'dead', reason: 'b' },
    ]).verdict,
    'dead',
  );
  assert.equal(
    combine([
      { verdict: 'ok', reason: 'a' },
      { verdict: 'unconfirmed', reason: 'b' },
    ]).verdict,
    'unconfirmed',
  );
  assert.equal(combine([{ verdict: 'ok', reason: 'a' }]).verdict, 'ok');
});

test('addresses on this machine are recognised', () => {
  assert.equal(isLocalUrl('http://127.0.0.1:3845/mcp'), true);
  assert.equal(isLocalUrl('http://localhost:31126/mcp'), true);
  assert.equal(isLocalUrl('https://mcp.example.com/mcp'), false);
  assert.equal(isLocalUrl('not a url'), false);
});
