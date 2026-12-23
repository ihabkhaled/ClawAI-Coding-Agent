import { parseMcpConfig } from '../mcp/mcp-config';

import {
  MAX_PLATFORM_INPUT_LENGTH,
  PLATFORM_CALLBACK_PORT,
  PLATFORM_HOST_LABEL_PATTERN,
  PLATFORM_HOST_NAME_PATTERN,
  PLATFORM_LOOPBACK_URL_PATTERN,
  PLATFORM_PLACEHOLDER_PATTERN,
  PLATFORM_UNSAFE_ARGUMENT_PATTERN,
} from './platform-server.constants';

import type { McpServerConfig } from '../mcp/mcp.types';
import type {
  PlatformEntry,
  PlatformInput,
  PlatformSignIn,
  PlatformTransport,
} from './platform-catalog.types';
import type {
  PlatformInputProblem,
  PlatformInputValues,
  PlatformServerOptions,
  PlatformServerResult,
  PlatformServerSetting,
} from './platform-server.types';

/** Checks one typed value against the catalogue's own rule for it. */
export function platformInputProblem(
  input: PlatformInput,
  value: string | undefined,
): PlatformInputProblem | undefined {
  let pattern: RegExp;
  try {
    pattern = new RegExp(input.pattern, 'u');
  } catch {
    // A catalogue row whose rule cannot be read refuses every value, so it is never connected.
    return 'pattern';
  }
  // A few values may be left empty, such as the default site; the pattern says which.
  if (value === undefined || value.trim() === '') return pattern.test('') ? undefined : 'missing';
  if (value.length > MAX_PLATFORM_INPUT_LENGTH) return 'too-long';
  if (/[\p{C}\u2028\u2029]/u.test(value)) return 'unsafe';
  return pattern.test(value) ? undefined : 'pattern';
}

/** One pass, so a value that itself reads `{other}` is never filled a second time. */
function fill(
  template: string,
  values: PlatformInputValues,
  encode: (value: string) => string | undefined,
): string | undefined {
  const refused: string[] = [];
  const text = template.replace(PLATFORM_PLACEHOLDER_PATTERN, (_match, id: string) => {
    const value = Object.hasOwn(values, id) ? values[id] : undefined;
    const encoded = value === undefined ? undefined : encode(value);
    if (encoded === undefined) refused.push(id);
    return encoded ?? '';
  });
  return refused.length === 0 ? text : undefined;
}

/** `encodeURIComponent`, and the five characters it leaves that a URL may read differently. */
function encodeUrlValue(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/gu,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

/**
 * What a value may be inside a host. Before a fixed ending it is one or more
 * labels, so the ending stays the vendor's. At the end it is one label or a DNS
 * name: the user's own server, or a region the catalogue's pattern lists.
 */
function hostValue(hostTemplate: string): (value: string) => string | undefined {
  const open = /\}(?::\d+)?$/u.test(hostTemplate);
  return (value) => {
    const labels = value.split('.');
    const plain = labels.every((label) => PLATFORM_HOST_LABEL_PATTERN.test(label));
    const allowed =
      plain && (!open || labels.length === 1 || PLATFORM_HOST_NAME_PATTERN.test(value));
    return allowed ? value.toLowerCase() : undefined;
  };
}

/** The address read back must be the one built: same host, and the path, query and fragment unchanged. */
function readsBack(filled: string, host: string, rest: string): boolean {
  if (!URL.canParse(filled)) return false;
  const url = new URL(filled);
  const read = `${url.pathname}${url.search}${url.hash}`;
  return url.host === host && read === (rest === '' ? '/' : rest);
}

/**
 * A program on this computer, such as a desktop app: a fixed loopback address
 * with the port written out. No input may touch the host or the port.
 */
function fillLoopbackUrl(template: string, values: PlatformInputValues): string | undefined {
  const parts = PLATFORM_LOOPBACK_URL_PATTERN.exec(template);
  if (parts === null) return undefined;
  const [, host = '', port = '', restTemplate = ''] = parts;
  const number = Number(port);
  if (number < 1_024 || number > 65_535) return undefined;
  const rest = fill(restTemplate, values, encodeUrlValue);
  if (rest === undefined) return undefined;
  const filled = `http://${host}:${port}${rest}`;
  return readsBack(filled, `${host}:${port}`, rest) ? filled : undefined;
}

/**
 * Fills an https address, or a fixed loopback one. Undefined when a value would
 * change the host, the port or the shape of the path: the parsed address must
 * read back exactly as the catalogue's address with the encoded values in it.
 */
export function fillPlatformUrl(template: string, values: PlatformInputValues): string | undefined {
  if (template.startsWith('http://')) return fillLoopbackUrl(template, values);
  const parts = /^https:\/\/([^/?#]+)(.*)$/u.exec(template);
  if (parts === null) return undefined;
  const [, hostTemplate = '', restTemplate = ''] = parts;
  const host = fill(hostTemplate, values, hostValue(hostTemplate));
  const rest = fill(restTemplate, values, encodeUrlValue);
  if (host === undefined || rest === undefined) return undefined;
  const filled = `https://${host}${rest}`;
  return readsBack(filled, host.toLowerCase().replace(/:443$/u, ''), rest) ? filled : undefined;
}

/** One argument or variable value. A value may not turn the argument into an option. */
function fillArgument(template: string, values: PlatformInputValues): string | undefined {
  if (template.startsWith('https://')) return fillPlatformUrl(template, values);
  const filled = fill(template, values, (value) =>
    PLATFORM_UNSAFE_ARGUMENT_PATTERN.test(value) ? undefined : value,
  );
  if (filled === undefined) return undefined;
  return filled.startsWith('-') && !template.startsWith('-') ? undefined : filled;
}

function fillAll(templates: readonly string[], values: PlatformInputValues): string[] | undefined {
  const filled: string[] = [];
  for (const template of templates) {
    const value = fillArgument(template, values);
    if (value === undefined) return undefined;
    filled.push(value);
  }
  return filled;
}

function stdioSetting(
  transport: Extract<PlatformTransport, { kind: 'stdio' }>,
  values: PlatformInputValues,
): PlatformServerSetting | undefined {
  const variables = transport.env ?? {};
  const args = fillAll(transport.args, values);
  const env = fillAll(Object.values(variables), values);
  if (args === undefined || env === undefined) return undefined;
  const names = Object.keys(variables);
  return {
    type: 'stdio',
    command: transport.command,
    args,
    ...(names.length === 0
      ? {}
      : { env: Object.fromEntries(names.map((name, index) => [name, env[index] ?? ''])) }),
  };
}

function transportSetting(
  transport: PlatformTransport,
  values: PlatformInputValues,
): PlatformServerSetting | undefined {
  if (transport.kind === 'stdio') return stdioSetting(transport, values);
  const url = fillPlatformUrl(transport.url, values);
  return url === undefined ? undefined : { type: 'http', url };
}

type OAuthSignIn = Extract<PlatformSignIn, { kind: 'oauth' }>;

function oauthSetting(signIn: OAuthSignIn, options: PlatformServerOptions): PlatformServerSetting {
  const { clientSecret, endpoints, needsClientId, scopes } = signIn;
  const secret =
    clientSecret === 'required' ||
    (clientSecret === 'optional' && options.hasClientSecret === true);
  return {
    ...(needsClientId ? { clientId: options.clientId, callbackPort: PLATFORM_CALLBACK_PORT } : {}),
    ...(needsClientId && secret ? { clientSecretRequired: true } : {}),
    ...(endpoints === undefined
      ? {}
      : { authorizationEndpoint: endpoints.authorization, tokenEndpoint: endpoints.token }),
    ...(scopes === undefined ? {} : { scopes: [...scopes] }),
  };
}

/** Says how the server signs in. A token or a client secret is never part of a setting. */
function signInSetting(
  entry: PlatformEntry,
  options: PlatformServerOptions,
): PlatformServerSetting {
  const { signIn } = entry;
  if (signIn.kind === 'none') return {};
  if (signIn.kind === 'oauth') return { oauth: oauthSetting(signIn, options) };
  const { placement } = signIn;
  return {
    credential: {
      placement: placement.in === 'basic' ? { in: 'basic', username: options.username } : placement,
    },
  };
}

function missingOption(
  { signIn }: PlatformEntry,
  options: PlatformServerOptions,
): 'client-id' | 'username' | undefined {
  if (signIn.kind === 'oauth' && signIn.needsClientId && (options.clientId ?? '') === '') {
    return 'client-id';
  }
  const basic = signIn.kind === 'token' && signIn.placement.in === 'basic';
  return basic && (options.username ?? '') === '' ? 'username' : undefined;
}

/**
 * Turns a catalogue entry and the user's values into the one entry written to
 * `clawAI.mcpServers`. Pure, and total: anything doubtful is a named refusal.
 * The result went through the same schema the registry reads settings with.
 */
export function buildPlatformServer(
  entry: PlatformEntry,
  values: PlatformInputValues,
  options: PlatformServerOptions = {},
): PlatformServerResult {
  for (const input of entry.inputs ?? []) {
    const problem = platformInputProblem(input, values[input.id]);
    if (problem !== undefined) return { ok: false, problem, inputId: input.id };
  }
  const missing = missingOption(entry, options);
  if (missing !== undefined) return { ok: false, problem: missing };
  const transport = transportSetting(entry.transport, values);
  if (transport === undefined) return { ok: false, problem: 'address' };
  const setting = { ...transport, ...signInSetting(entry, options) };
  const server = parseMcpConfig({ servers: { [entry.id]: setting } }, 'user').servers[0];
  return server === undefined ? { ok: false, problem: 'invalid' } : { ok: true, setting, server };
}

/** Exactly what will be contacted or started, on one line, with nothing left out. */
export function platformTarget(server: McpServerConfig): string {
  if (server.transport === 'http') return server.url;
  return [server.command, ...server.args]
    .map((part) => (/^[^\s"]+$/u.test(part) ? part : JSON.stringify(part)))
    .join(' ');
}
