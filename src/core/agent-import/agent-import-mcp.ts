import { isAdmissibleMcpUrl, mcpServerEntrySchema, mcpServerNameSchema } from '../mcp/mcp-config';
import { mcpHttpCredentialSchema, mcpStdioCredentialSchema } from '../mcp/mcp-credential-schema';
import { redactText } from '../redaction';

import {
  CREDENTIAL_HEADER_PATTERN,
  IMPORT_MAX_MCP_SERVERS,
  IMPORT_PREVIEW_CHARACTERS,
  OPAQUE_VALUE_PATTERN,
  SECRET_NAME_PATTERN,
  SECRET_VALUE_PATTERNS,
} from './agent-import.constants';

import type {
  ImportCandidate,
  ImportNoteCode,
  ImportSkipCode,
  ImportSourceFile,
} from './agent-import.types';

type Entry = Record<string, unknown>;

type Converted =
  | { readonly entry: Entry; readonly notes: readonly ImportNoteCode[] }
  | { readonly skip: ImportSkipCode };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function secretShaped(value: string): boolean {
  return (
    redactText(value) !== value || SECRET_VALUE_PATTERNS.some((pattern) => pattern.test(value))
  );
}

/** A value that is a secret, or a reference to one that is not stored here. */
export function looksSecret(name: string, value: string): boolean {
  return (
    SECRET_NAME_PATTERN.test(name) ||
    value.includes('${') ||
    OPAQUE_VALUE_PATTERN.test(value) ||
    secretShaped(value)
  );
}

/** A command line that carries a secret: `--token abc`, `--api-key=abc`, or a token-shaped word. */
function argumentsHoldSecret(args: readonly string[]): boolean {
  return args.some((arg, index) => {
    const flag = /^--?([\w-]+)(?:=(.+))?$/u.exec(arg);
    if (flag !== null && SECRET_NAME_PATTERN.test(flag[1] ?? '')) {
      return flag[2] !== undefined || index + 1 < args.length;
    }
    return !arg.startsWith('-') && secretShaped(arg);
  });
}

function stringList(value: unknown): readonly string[] | undefined {
  if (value === undefined) return [];
  if (!Array.isArray(value)) return undefined;
  return value.every((item): item is string => typeof item === 'string') ? value : undefined;
}

function stringRecord(value: unknown): Record<string, string> | undefined {
  if (value === undefined) return {};
  if (!isRecord(value)) return undefined;
  const pairs = Object.entries(value);
  return pairs.every(([, item]) => typeof item === 'string')
    ? Object.fromEntries(pairs.map(([key, item]) => [key, String(item)]))
    : undefined;
}

/** Splits a record into what is kept and the names whose values are not copied. */
function keepPlain(record: Record<string, string>): {
  readonly kept: Record<string, string>;
  readonly dropped: readonly string[];
} {
  const kept: Record<string, string> = {};
  const dropped: string[] = [];
  for (const [name, value] of Object.entries(record)) {
    if (looksSecret(name, value) || CREDENTIAL_HEADER_PATTERN.test(name)) dropped.push(name);
    else kept[name] = value;
  }
  return { kept, dropped };
}

function stdioServer(raw: Entry): Converted {
  const args = stringList(raw.args);
  const env = stringRecord(raw.env);
  if (typeof raw.command !== 'string' || args === undefined || env === undefined) {
    return { skip: 'invalid' };
  }
  if (argumentsHoldSecret([raw.command, ...args])) return { skip: 'secret-in-command' };
  const { kept, dropped } = keepPlain(env);
  const credential = dropped
    .map((name) => ({ placement: { in: 'env', name } }))
    .find((candidate) => mcpStdioCredentialSchema.safeParse(candidate).success);
  return {
    entry: {
      command: raw.command,
      args,
      env: kept,
      ...(credential === undefined ? {} : { credential }),
    },
    notes: dropped.length === 0 ? [] : ['secrets-dropped'],
  };
}

function headerCredential(dropped: readonly string[]): Entry | undefined {
  const bearer = dropped.find((name) => name.toLowerCase() === 'authorization');
  if (bearer !== undefined) return { placement: { in: 'bearer' } };
  return dropped
    .filter((name) => !CREDENTIAL_HEADER_PATTERN.test(name))
    .map((name): Entry => ({ placement: { in: 'header', name } }))
    .find((candidate) => mcpHttpCredentialSchema.safeParse(candidate).success);
}

function urlHoldsSecret(address: string): boolean {
  try {
    const url = new URL(address);
    return [...url.searchParams].some(([name, value]) => looksSecret(name, value));
  } catch {
    return true;
  }
}

function httpServer(raw: Entry): Converted {
  const headers = stringRecord(raw.headers);
  const address = raw.url;
  if (typeof address !== 'string' || headers === undefined || !isAdmissibleMcpUrl(address)) {
    return { skip: 'invalid' };
  }
  if (urlHoldsSecret(address)) return { skip: 'secret-in-command' };
  const { kept, dropped } = keepPlain(headers);
  const credential = headerCredential(dropped);
  return {
    entry: {
      type: 'http',
      url: address,
      headers: kept,
      ...(credential === undefined ? {} : { credential }),
    },
    notes: dropped.length === 0 ? [] : ['secrets-dropped'],
  };
}

/** One server as another agent wrote it, in the shape this extension reads, or why not. */
export function convertMcpServer(raw: unknown): Converted {
  if (!isRecord(raw)) return { skip: 'invalid' };
  const type = raw.type;
  const converted =
    type === undefined || type === 'stdio'
      ? stdioServer(raw)
      : type === 'http' || type === 'streamable-http'
        ? httpServer(raw)
        : { skip: 'unsupported' as const };
  if ('skip' in converted) return converted;
  return mcpServerEntrySchema.safeParse(converted.entry).success ? converted : { skip: 'invalid' };
}

function parse(content: string): unknown {
  try {
    return JSON.parse(content) as unknown;
  } catch {
    return undefined;
  }
}

export interface McpConversion {
  readonly candidates: readonly ImportCandidate[];
  readonly skipped: readonly { readonly from: string; readonly code: ImportSkipCode }[];
}

/** The servers of a project `.mcp.json`, each as a candidate for `.clawai/mcp.json`. */
export function convertMcpFile(file: ImportSourceFile, target: string): McpConversion {
  const parsed = parse(file.content);
  const servers = isRecord(parsed) ? parsed.mcpServers : undefined;
  if (!isRecord(servers))
    return { candidates: [], skipped: [{ from: file.path, code: 'invalid' }] };
  const candidates: ImportCandidate[] = [];
  const skipped: { from: string; code: ImportSkipCode }[] = [];
  for (const [name, raw] of Object.entries(servers).slice(0, IMPORT_MAX_MCP_SERVERS)) {
    const converted = mcpServerNameSchema.safeParse(name).success
      ? convertMcpServer(raw)
      : ({ skip: 'invalid' } as const);
    if ('skip' in converted) {
      skipped.push({ from: `${file.path}: ${name}`, code: converted.skip });
      continue;
    }
    candidates.push({
      id: `claude-code:mcp-server:${file.scope}:${name}`,
      source: 'claude-code',
      kind: 'mcp-server',
      scope: file.scope,
      name,
      from: file.path,
      target,
      preview: JSON.stringify(converted.entry).slice(0, IMPORT_PREVIEW_CHARACTERS),
      notes: converted.notes,
      write: { kind: 'mcp', name, entry: converted.entry },
    });
  }
  return { candidates, skipped };
}
