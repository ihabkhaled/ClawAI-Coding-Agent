// Pure decision logic for the platform catalogue check. No network, no file access here:
// the runner (check-platform-catalog.mjs) gathers the answers, this module judges them.
import { URL } from 'node:url';

/** Verdicts an entry can end with. `unconfirmed` is never a reason to remove an entry. */
export const VERDICTS = ['ok', 'template', 'dead', 'unconfirmed', 'skipped'];

/** What kind of failure a thrown network error is. */
export function classifyNetworkError(error) {
  const code = String(error?.cause?.code ?? error?.code ?? '');
  const name = String(error?.name ?? '');
  if (code === 'ENOTFOUND' || code === 'EAI_NODATA') return 'dns';
  if (name === 'AbortError' || name === 'TimeoutError' || code === 'ETIMEDOUT') return 'timeout';
  return 'other';
}

function parseJsonLoose(text) {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** A JSON-RPC message from a plain JSON body or from the first `data:` line of an event stream. */
export function parseRpcBody(text) {
  const direct = parseJsonLoose(text);
  if (direct && typeof direct === 'object') return direct;
  for (const line of String(text).split(/\r?\n/)) {
    if (!line.startsWith('data:')) continue;
    const parsed = parseJsonLoose(line.slice(5).trim());
    if (parsed && typeof parsed === 'object') return parsed;
  }
  return undefined;
}

/**
 * Judge the answer to one MCP `initialize` POST.
 * Returns `{ verdict: 'ok', reason }` or `{ verdict: 'unclear', reason }`; the caller then
 * looks at the public metadata and only then decides dead or unconfirmed.
 */
export function classifyInitialize(answer) {
  const { status, headers = {}, body = '' } = answer;
  const challenge = headers['www-authenticate'];
  if (status === 200) {
    const rpc = parseRpcBody(body);
    if (rpc && rpc.jsonrpc === '2.0' && rpc.result !== undefined) {
      return { verdict: 'ok', reason: 'mcp-result' };
    }
    if (rpc && rpc.jsonrpc === '2.0' && rpc.error !== undefined) {
      return { verdict: 'ok', reason: 'mcp-error-reply' };
    }
    return { verdict: 'unclear', reason: 'status 200 but not an MCP message' };
  }
  if (status === 401 || status === 403) {
    if (challenge) return { verdict: 'ok', reason: 'auth-challenge' };
    const json = parseJsonLoose(body);
    if (json && (json.resource_metadata || json.authorization_servers)) {
      return { verdict: 'ok', reason: 'auth-metadata-in-body' };
    }
    return { verdict: 'unclear', reason: `status ${status} without a challenge` };
  }
  return { verdict: 'unclear', reason: `status ${status}` };
}

/** True when a retry could change the verdict: a timeout, a block, a busy or failing server. */
export function shouldRetry(answer) {
  if (answer.error) return answer.error !== 'dns';
  const { status } = answer;
  if (status === 429 || status >= 500) return true;
  if (status === 403 && !answer.headers?.['www-authenticate']) return true;
  return false;
}

/** True when a public metadata document names an issuer, an authorization endpoint or a resource. */
export function isValidMetadata(answer) {
  if (!answer || answer.status !== 200) return false;
  const json = parseJsonLoose(answer.body ?? '');
  if (!json || typeof json !== 'object') return false;
  return Boolean(
    json.issuer ||
    json.authorization_endpoint ||
    json.resource ||
    (Array.isArray(json.authorization_servers) && json.authorization_servers.length > 0),
  );
}

/** Well-known addresses to read, in order, when the MCP address itself did not settle it. */
export function metadataUrls(url) {
  const u = new URL(url);
  const path = u.pathname.replace(/\/+$/, '');
  const base = `${u.protocol}//${u.host}`;
  const list = [];
  if (path) list.push(`${base}/.well-known/oauth-protected-resource${path}`);
  list.push(`${base}/.well-known/oauth-protected-resource`);
  list.push(`${base}/.well-known/oauth-authorization-server`);
  list.push(`${base}/.well-known/openid-configuration`);
  return list;
}

/** An address on this machine (a desktop app's own server): nothing public to check. */
export function isLocalUrl(url) {
  try {
    const host = new URL(url).hostname;
    return host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host === '::1';
  } catch {
    return false;
  }
}

/** Placeholder names in an address, in order. */
export function placeholdersIn(url) {
  return [...String(url).matchAll(/\{([a-zA-Z0-9_-]+)\}/g)].map((m) => m[1]);
}

/**
 * How to check an address with `{id}` placeholders. `fill` gives the text for each id.
 * `hostOnlyPlaceholder`: the whole host is typed by the user, so nothing public can be checked.
 */
export function templateCheck(url, fill) {
  const names = placeholdersIn(url);
  if (names.length === 0) return { isTemplate: false, checkUrl: url };
  const afterScheme = url.replace(/^[a-z]+:\/\//i, '');
  const host = afterScheme.split('/')[0];
  if (/^\{[a-zA-Z0-9_-]+\}$/.test(host)) {
    return { isTemplate: true, hostOnlyPlaceholder: true, checkUrl: undefined };
  }
  const filled = url.replace(/\{([a-zA-Z0-9_-]+)\}/g, (_m, id) =>
    encodeURIComponent(fill[id] ?? id),
  );
  const hostHasPlaceholder = host.includes('{');
  let parentUrl;
  if (hostHasPlaceholder) {
    const parentHost = host.split('.').slice(1).join('.');
    if (parentHost && !parentHost.includes('{')) parentUrl = `https://${parentHost}/`;
  }
  return { isTemplate: true, hostOnlyPlaceholder: false, checkUrl: filled, parentUrl };
}

/**
 * Final verdict for a http entry that has no placeholder.
 * `initial`: the (retried) initialize answer; `metadata`: answers of the well-known reads, if any.
 */
export function decideHttp({ initial, metadata = [] }) {
  if (initial.error) {
    if (initial.error === 'dns') return { verdict: 'dead', reason: 'name does not resolve' };
    return { verdict: 'unconfirmed', reason: `request ${initial.error} twice` };
  }
  const judged = classifyInitialize(initial);
  if (judged.verdict === 'ok') return { verdict: 'ok', reason: judged.reason };
  if (metadata.some(isValidMetadata)) return { verdict: 'ok', reason: 'public-metadata' };
  if (initial.status === 404 || initial.status === 410) {
    return { verdict: 'dead', reason: `status ${initial.status} and no public metadata` };
  }
  return { verdict: 'unconfirmed', reason: `${judged.reason}; no public metadata` };
}

/** Verdict for a templated address: any HTTP answer counts, a name that never resolves does not. */
export function decideTemplate({ hostOnlyPlaceholder, initial, parent }) {
  if (hostOnlyPlaceholder) {
    return { verdict: 'template', reason: 'host typed by the user, nothing public to check' };
  }
  if (initial && !initial.error)
    return { verdict: 'template', reason: `answered ${initial.status}` };
  if (parent && !parent.error) {
    return {
      verdict: 'template',
      reason: `tenant name not resolvable; parent answered ${parent.status}`,
    };
  }
  const error = (initial && initial.error) || 'no answer';
  if (error === 'dns') {
    // A made-up tenant name often has no DNS record at all; that proves nothing about the vendor.
    return {
      verdict: 'unconfirmed',
      reason: 'made-up tenant name does not resolve; parent not answering',
    };
  }
  return { verdict: 'unconfirmed', reason: `request ${error}` };
}

/** Both sign-in addresses must answer; 404 and 410 and server errors do not count. */
export function decideEndpoint(answer) {
  if (answer.error === 'dns') return { verdict: 'dead', reason: 'name does not resolve' };
  if (answer.error) return { verdict: 'unconfirmed', reason: `request ${answer.error}` };
  if (answer.status === 404 || answer.status === 410) {
    return { verdict: 'dead', reason: `status ${answer.status}` };
  }
  if (answer.status >= 500) return { verdict: 'unconfirmed', reason: `status ${answer.status}` };
  return { verdict: 'ok', reason: `answered ${answer.status}` };
}

/** The exact package and version in a stdio command, or a skip note. */
export function packageOf(transport) {
  if (transport.command === 'docker') return { kind: 'docker', note: 'Docker image, not checked' };
  const first = transport.args.find((a) => !a.startsWith('-'));
  if (!first) return { kind: 'none', note: 'no package argument' };
  if (transport.command === 'npx') {
    const m = /^(@[^/@]+\/[^@]+|[^@/]+)@(.+)$/.exec(first);
    return m ? { kind: 'npm', name: m[1], version: m[2] } : { kind: 'npm', name: first };
  }
  const m = /^([A-Za-z0-9._-]+)(?:==|@)(.+)$/.exec(first);
  return m ? { kind: 'pypi', name: m[1], version: m[2] } : { kind: 'pypi', name: first };
}

/** The one address that proves the pinned version exists. */
export function packageUrl(pkg) {
  if (pkg.kind === 'npm') {
    const name = pkg.name.startsWith('@') ? `@${encodeURIComponent(pkg.name.slice(1))}` : pkg.name;
    return `https://registry.npmjs.org/${name}/${pkg.version ?? 'latest'}`;
  }
  return `https://pypi.org/pypi/${pkg.name}/${pkg.version ? `${pkg.version}/` : ''}json`;
}

/** Verdict from the registry answer for one pinned package. */
export function decidePackage(pkg, answer) {
  if (pkg.kind === 'docker' || pkg.kind === 'none') return { verdict: 'skipped', reason: pkg.note };
  if (!pkg.version) return { verdict: 'unconfirmed', reason: 'no pinned version in the entry' };
  if (answer.error) {
    if (answer.error === 'dns') return { verdict: 'unconfirmed', reason: 'registry not reachable' };
    return { verdict: 'unconfirmed', reason: `registry request ${answer.error}` };
  }
  if (answer.status === 200) return { verdict: 'ok', reason: `${pkg.name}@${pkg.version} exists` };
  if (answer.status === 404) {
    return { verdict: 'dead', reason: `${pkg.name}@${pkg.version} not in the registry` };
  }
  return { verdict: 'unconfirmed', reason: `registry answered ${answer.status}` };
}

/** Worst verdict of several parts of one entry (dead, then unconfirmed, then the rest). */
export function combine(parts) {
  const order = ['dead', 'unconfirmed', 'template', 'ok', 'skipped'];
  const verdict = order.find((v) => parts.some((p) => p.verdict === v)) ?? 'skipped';
  return {
    verdict,
    reason: parts
      .filter((p) => p.verdict === verdict)
      .map((p) => p.reason)
      .join('; '),
  };
}
