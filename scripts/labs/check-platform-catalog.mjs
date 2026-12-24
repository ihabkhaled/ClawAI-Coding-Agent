#!/usr/bin/env node
// Checks every platform catalogue entry with free public requests only.
// No sign-in, no credentials, no registration. One gentle request per distinct address;
// a failed request is repeated once before the entry is called unconfirmed.
//
// Usage: node scripts/labs/check-platform-catalog.mjs [report.json] [--ids=a,b]
// Exit 1 when any entry is dead.
/* global AbortSignal, console, fetch, process, setTimeout, TextDecoder, URL */
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

import { buildSync } from 'esbuild';

import {
  classifyInitialize,
  classifyNetworkError,
  combine,
  decideEndpoint,
  decideHttp,
  decidePackage,
  decideTemplate,
  isLocalUrl,
  metadataUrls,
  packageOf,
  packageUrl,
  shouldRetry,
  templateCheck,
} from './platform-probe.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const TIMEOUT_MS = 10_000;
const MAX_AT_ONCE = 8;
const HOST_GAP_MS = 400;
const RETRY_WAIT_MS = 2_000;
const CLIENT = 'platform-catalog-check/1.0';

const INITIALIZE_BODY = JSON.stringify({
  jsonrpc: '2.0',
  id: 1,
  method: 'initialize',
  params: {
    protocolVersion: '2025-06-18',
    capabilities: {},
    clientInfo: { name: 'platform-catalog-check', version: '1.0' },
  },
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function loadCatalog() {
  const dir = mkdtempSync(join(tmpdir(), 'platform-catalog-'));
  const outfile = join(dir, 'catalog.mjs');
  buildSync({
    entryPoints: [join(ROOT, 'src/core/platforms/platform-catalog.ts')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile,
    logLevel: 'silent',
  });
  return import(pathToFileURL(outfile).href).then((m) => m.PLATFORM_CATALOG);
}

// One request per host at a time, with a short gap, so no vendor is hit in a burst.
const hostChains = new Map();
function gentle(url, task) {
  const host = new URL(url).host;
  const previous = hostChains.get(host) ?? Promise.resolve();
  const next = previous.then(async () => {
    try {
      return await task();
    } finally {
      await sleep(HOST_GAP_MS);
    }
  });
  hostChains.set(
    host,
    next.catch(() => undefined),
  );
  return next;
}

async function request(url, { method = 'GET', post = false, form = false } = {}) {
  const headers = { 'User-Agent': CLIENT, Accept: 'application/json, text/event-stream' };
  if (post) headers['Content-Type'] = 'application/json';
  if (form) headers['Content-Type'] = 'application/x-www-form-urlencoded';
  try {
    const res = await fetch(url, {
      method: post || form ? 'POST' : method,
      headers,
      // A token address refuses GET by design; an empty form POST carries no credential.
      body: post ? INITIALIZE_BODY : form ? '' : undefined,
      redirect: 'follow',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const text = await readLimited(res);
    const out = {};
    res.headers.forEach((v, k) => {
      out[k.toLowerCase()] = v;
    });
    return { status: res.status, headers: out, body: text };
  } catch (error) {
    return { error: classifyNetworkError(error) };
  }
}

async function readLimited(res) {
  try {
    const reader = res.body?.getReader();
    if (!reader) return '';
    const decoder = new TextDecoder();
    let text = '';
    while (text.length < 65_536) {
      const { done, value } = await reader.read();
      if (done) break;
      text += decoder.decode(value, { stream: true });
    }
    await reader.cancel().catch(() => undefined);
    return text;
  } catch {
    return '';
  }
}

// Same address is asked once per run, whatever number of entries share it.
const cache = new Map();
function cached(key, run) {
  if (!cache.has(key)) cache.set(key, run());
  return cache.get(key);
}

async function withRetry(url, options) {
  return cached(`${options?.post ? 'POST' : options?.form ? 'FORM' : 'GET'} ${url}`, async () => {
    let answer = await gentle(url, () => request(url, options));
    if (shouldRetry(answer)) {
      await sleep(RETRY_WAIT_MS);
      answer = await gentle(url, () => request(url, options));
    }
    return answer;
  });
}

async function checkHttp(entry) {
  const url = entry.transport.url;
  if (isLocalUrl(url))
    return { verdict: 'skipped', reason: 'address on this machine, nothing public' };
  const fill = Object.fromEntries((entry.inputs ?? []).map((i) => [i.id, i.placeholder ?? i.id]));
  const template = templateCheck(url, fill);
  if (template.isTemplate) {
    if (template.hostOnlyPlaceholder) return decideTemplate({ hostOnlyPlaceholder: true });
    const initial = await withRetry(template.checkUrl, { post: true });
    let parent;
    if (initial.error === 'dns' && template.parentUrl) parent = await withRetry(template.parentUrl);
    return decideTemplate({ initial, parent });
  }
  const initial = await withRetry(url, { post: true });
  const metadata = [];
  if (!initial.error && classifyInitialize(initial).verdict !== 'ok') {
    for (const candidate of metadataUrls(url)) {
      const answer = await withRetry(candidate);
      metadata.push(answer);
      if (answer.status === 200 && decideHttp({ initial, metadata }).verdict === 'ok') break;
    }
  }
  return decideHttp({ initial, metadata });
}

async function checkStdio(entry) {
  const pkg = packageOf(entry.transport);
  if (pkg.kind === 'docker' || pkg.kind === 'none') return decidePackage(pkg, {});
  const answer = await withRetry(packageUrl(pkg));
  return decidePackage(pkg, answer);
}

async function checkEndpoints(entry) {
  if (entry.signIn.kind !== 'oauth' || !entry.signIn.endpoints) return undefined;
  const parts = [];
  const { authorization, token } = entry.signIn.endpoints;
  parts.push(decideEndpoint(await withRetry(authorization)));
  parts.push(decideEndpoint(await withRetry(token, { form: true })));
  return combine(parts);
}

async function checkEntry(entry) {
  const parts = [];
  parts.push(entry.transport.kind === 'http' ? await checkHttp(entry) : await checkStdio(entry));
  const endpoints = await checkEndpoints(entry);
  if (endpoints) parts.push(endpoints);
  return { id: entry.id, kind: entry.transport.kind, ...combine(parts) };
}

async function pool(items, worker, size) {
  const results = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (next < items.length) {
        const index = next++;
        results[index] = await worker(items[index]);
      }
    }),
  );
  return results;
}

async function main() {
  const args = process.argv.slice(2);
  const reportPath = args.find((a) => !a.startsWith('--'));
  const idsArg = args.find((a) => a.startsWith('--ids='));
  const only = idsArg ? new Set(idsArg.slice(6).split(',')) : undefined;
  const catalog = (await loadCatalog()).filter((e) => !only || only.has(e.id));
  const results = await pool(catalog, checkEntry, MAX_AT_ONCE);

  const counts = {};
  for (const r of results) counts[r.verdict] = (counts[r.verdict] ?? 0) + 1;
  for (const r of results) {
    console.log(`${r.verdict.padEnd(11)} ${r.kind.padEnd(5)} ${r.id.padEnd(34)} ${r.reason}`);
  }
  console.log(`\nchecked ${results.length}: ${JSON.stringify(counts)}`);
  if (reportPath) {
    writeFileSync(
      resolve(reportPath),
      `${JSON.stringify({ date: new Date().toISOString().slice(0, 10), counts, results }, null, 2)}\n`,
    );
  }
  process.exit(results.some((r) => r.verdict === 'dead') ? 1 : 0);
}

main().catch((error) => {
  console.error(String(error?.message ?? error));
  process.exit(2);
});
