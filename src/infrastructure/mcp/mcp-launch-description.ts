import { inheritedEnvironment } from '../../core/inherited-environment';
import {
  MCP_SENSITIVE_ASSIGNMENT_PATTERN,
  MCP_SENSITIVE_FLAG_PATTERN,
  MCP_SENSITIVE_QUERY_NAME,
} from '../../core/mcp/mcp-launch.constants';
import { redactText, vendorKeyPattern } from '../../core/redaction';
import { trustedExecutable } from '../spawn-from-path';

import { resolveStdioCwd } from './mcp-connection-factory';
import { credentialName } from './mcp-credential-connection';

import type {
  McpHttpServerConfig,
  McpServerConfig,
  McpStdioServerConfig,
} from '../../core/mcp/mcp.types';
import type { McpLaunchLabels } from './mcp-launch-description.types';

/** Control, format and line separator characters would let a value lie about itself. */
function visible(value: string): string {
  return value.replace(/[\p{Cc}\p{Cf}\u2028\u2029]/gu, (character) => {
    if (character === '\n') return '\\n';
    return `\\u{${(character.codePointAt(0) ?? 0).toString(16)}}`;
  });
}

/** The address as the connection will read it, with only real secrets masked. */
function shownUrl(candidate: string): string {
  if (!URL.canParse(candidate)) return visible(redactText(candidate));
  const url = new URL(candidate);
  const user = url.username === '' && url.password === '' ? '' : '[REDACTED]@';
  const query = url.search
    .slice(1)
    .split('&')
    .map((pair) => {
      const [name = ''] = pair.split('=');
      const secret = pair.includes('=') && MCP_SENSITIVE_QUERY_NAME.test(name);
      return secret ? `${name}=[REDACTED]` : pair;
    })
    .join('&');
  const search = url.search === '' ? '' : `?${query}`;
  return visible(`${url.protocol}//${user}${url.host}${url.pathname}${search}${url.hash}`);
}

/**
 * One argument, quoted so it cannot read as two. Only a recognised secret token
 * is masked: masking "the rest of the line" would hide code that runs.
 */
function shownArgument(argument: string, previous: string): string {
  if (MCP_SENSITIVE_FLAG_PATTERN.test(previous)) return '"[REDACTED]"';
  if (/^[a-z][a-z0-9+.-]*:\/\/\S+$/iu.test(argument)) return `"${shownUrl(argument)}"`;
  const masked = argument
    .replace(MCP_SENSITIVE_ASSIGNMENT_PATTERN, '$1[REDACTED]')
    .replace(vendorKeyPattern, '[REDACTED]');
  return visible(JSON.stringify(masked));
}

/** `--token VALUE` hides the value too, which text redaction cannot see across two arguments. */
function shownArguments(args: readonly string[]): string {
  const shown = args.map((argument, index) => shownArgument(argument, args[index - 1] ?? ''));
  return shown.length === 0 ? '-' : shown.join(' ');
}

/** `tokenName` is where the user's saved token goes; it belongs in the list, the token does not. */
function names(record: Readonly<Record<string, string>>, tokenName: string | undefined): string {
  const keys = [...Object.keys(record), ...(tokenName === undefined ? [] : [tokenName])];
  return keys.length === 0 ? '-' : visible(keys.join(', '));
}

/** The program the launch would run; the name as written when PATH has none. */
function resolvedCommand(server: McpStdioServerConfig, cwd: string | undefined): string {
  try {
    return trustedExecutable(
      server.command,
      cwd ?? process.cwd(),
      inheritedEnvironment(process.env, server.env),
    );
  } catch {
    return server.command;
  }
}

function stdioLines(
  server: McpStdioServerConfig,
  workspaceRoot: string | undefined,
  labels: McpLaunchLabels,
): string[] {
  let cwd: string | undefined;
  try {
    cwd = resolveStdioCwd(server, workspaceRoot);
  } catch (error: unknown) {
    const reason = error instanceof Error ? error.message : String(error);
    return [labels.unavailable(visible(redactText(reason)))];
  }
  return [
    labels.command(visible(resolvedCommand(server, cwd))),
    labels.cwd(visible(cwd ?? process.cwd())),
    labels.env(names(server.env, credentialName(server))),
    labels.args(shownArguments(server.args)),
  ];
}

function httpLines(server: McpHttpServerConfig, labels: McpLaunchLabels): string[] {
  return [
    labels.url(shownUrl(server.url)),
    labels.headers(names(server.headers, credentialName(server))),
  ];
}

/**
 * What approving this server means: where it was declared and exactly what would
 * be started or contacted. Nothing is cut: a description too long for the card
 * refuses the start. Environment and header values are never shown.
 */
export function describeMcpLaunch(
  server: McpServerConfig,
  workspaceRoot: string | undefined,
  labels: McpLaunchLabels,
): string {
  const lines =
    server.transport === 'stdio'
      ? stdioLines(server, workspaceRoot, labels)
      : httpLines(server, labels);
  return [labels.origin(server.origin), ...lines].join('\n');
}
