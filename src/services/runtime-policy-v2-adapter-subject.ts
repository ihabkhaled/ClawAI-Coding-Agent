import { z } from 'zod';

import { isDestructiveCall } from '../core/destructive-command-call';
import { mcpPolicySubject } from '../core/mcp/mcp-policy-classification';
import { MCP_TOOL_NAME } from '../core/mcp/mcp.constants';
import { POLICY_COMMAND_CHARACTERS, PROCESS_TOOL_NAME } from '../core/process-tool.constants';
import { SSH_READ_TOOL_NAME } from '../core/ssh-read.constants';

import type { PolicySubject } from '../core/policy-v2';
import type { ToolInvocation } from '../core/runtime/runtime-tool-contracts';

/**
 * What a project rule may match on: the tool, the operation, the paths the
 * call names and the command it would run.
 *
 * Paths are collected from the argument shapes the tools actually use rather
 * than by walking the whole object, so a rule matches what the call will touch
 * and not an unrelated string that happens to look like a path.
 */
// The argument shapes that name a path. Parsing them beats walking the object:
// a rule then matches what the call will touch, not an unrelated string that
// happens to look like a path, and nothing is read off an `any`.
export const pathBearingArgumentsSchema = z
  .object({
    // Empty names the workspace root, so listing it is a call that can be read.
    path: z.string().max(4_096).optional(),
    paths: z.array(z.string().min(1).max(4_096)).max(1_000).optional(),
    // A flat rename or copy, and an export. Other tools may use these names for
    // something else, which is no path rather than a call that cannot be read.
    destination: z.string().min(1).max(4_096).optional().catch(undefined),
    output: z
      .object({ path: z.string().min(1).max(4_096) })
      .loose()
      .optional()
      .catch(undefined),
    transaction: z
      .object({
        operations: z
          .array(
            z
              .object({
                path: z.string().min(1).max(4_096).optional(),
                destination: z.string().min(1).max(4_096).optional(),
              })
              .loose(),
          )
          .max(1_000)
          .optional(),
      })
      .loose()
      .optional(),
    executable: z.string().min(1).max(4_096).optional(),
    arguments: z.array(z.string().max(32_768)).max(1_000).optional(),
    url: z.string().min(1).max(4_096).optional(),
    script: z.string().min(1).max(32_768).optional(),
    method: z.string().min(1).max(16).optional(),
    executablePath: z.string().min(1).max(4_096).optional(),
    // No `.min(1)`: an empty cwd is just a path rule with nothing to match,
    // never a reason for the whole subject to fail to parse and fall back to
    // one with no paths or command at all (see `policySubject`).
    cwd: z.string().max(4_096).optional(),
    data: z.string().max(65_536).optional(),
    lines: z.number().int().optional(),
    host: z.string().max(255).optional(),
    service: z.string().max(255).optional(),
  })
  .loose();

/**
 * The hosts a call names, for domain rules to match against.
 *
 * Parsed with the URL parser rather than a pattern, so `https://evil.test/#a.trusted.test`
 * yields `evil.test` and not the host someone hoped a reader would see. A URL
 * that does not parse contributes nothing: the tool's own guard is what
 * rejects it, and inventing a host here would be inventing a policy subject.
 */
function subjectDomains(parsed: z.infer<typeof pathBearingArgumentsSchema>): string[] {
  if (parsed.url === undefined) return [];
  try {
    return [new URL(parsed.url).hostname.toLowerCase()];
  } catch {
    return [];
  }
}

/**
 * The command a rule matches on. A shell script is the command itself, an HTTP
 * request is its method and URL, for workspace.command and workspace.process it
 * is the executable and its arguments, and for a process write it is the data.
 */
export function subjectCommand(
  tool: string,
  operation: string,
  parsed: z.infer<typeof pathBearingArgumentsSchema>,
): string | undefined {
  if (tool === SSH_READ_TOOL_NAME) {
    return ['ssh', parsed.host, operation, parsed.service].filter(Boolean).join(' ');
  }
  if (parsed.script !== undefined) return parsed.script;
  if (tool === 'http.request' && parsed.method !== undefined && parsed.url !== undefined) {
    return `${parsed.method.toUpperCase()} ${parsed.url}`;
  }
  if (tool === PROCESS_TOOL_NAME && parsed.data !== undefined) return parsed.data;
  const executable = tool === PROCESS_TOOL_NAME ? parsed.executablePath : parsed.executable;
  if (executable === undefined) return undefined;
  return [executable, ...(parsed.arguments ?? [])].join(' ');
}

function subjectPaths(parsed: z.infer<typeof pathBearingArgumentsSchema>): string[] {
  const named = [
    parsed.path,
    parsed.destination,
    parsed.output?.path,
    parsed.cwd === '' ? undefined : parsed.cwd,
    ...(parsed.paths ?? []),
    ...(parsed.transaction?.operations ?? []).flatMap((operation) => [
      operation.path,
      operation.destination,
    ]),
  ];
  return [...new Set(named.filter((value): value is string => value !== undefined))];
}

const rootedSchema = z.object({ rootKey: z.string().optional() }).loose();
const rootsSchema = rootedSchema.extend({
  transaction: z
    .object({ operations: z.array(rootedSchema).optional() })
    .loose()
    .optional(),
});

/** Every workspace folder a call names. */
export function subjectRoots(args: unknown): string[] {
  const parsed = rootsSchema.safeParse(args);
  if (!parsed.success) return [];
  const named = [parsed.data, ...(parsed.data.transaction?.operations ?? [])];
  return [...new Set(named.flatMap(({ rootKey }) => (rootKey === undefined ? [] : [rootKey])))];
}

/**
 * What a project rule may match on: the tool, the operation, the paths the
 * call names and the command it would run.
 *
 * Malformed arguments yield a subject with no paths rather than throwing. The
 * tool's own schema is what rejects them; refusing to classify here would turn
 * a bad argument into a policy failure.
 */
export function policySubject(invocation: ToolInvocation): PolicySubject {
  if (invocation.toolName === MCP_TOOL_NAME) {
    return mcpPolicySubject(invocation.operation, invocation.toolName, invocation.arguments);
  }
  const parsed = pathBearingArgumentsSchema.safeParse(invocation.arguments);
  const base = { tool: invocation.toolName, operation: invocation.operation };
  if (!parsed.success) return { ...base, paths: [], domains: [] };
  const command = subjectCommand(invocation.toolName, invocation.operation, parsed.data);
  return {
    ...base,
    ...(isDestructiveCall(invocation.toolName, invocation.operation, invocation.arguments)
      ? { destructiveCommand: true }
      : {}),
    paths: subjectPaths(parsed.data),
    domains: subjectDomains(parsed.data),
    ...(command === undefined ? {} : { command: command.slice(0, POLICY_COMMAND_CHARACTERS) }),
  };
}
