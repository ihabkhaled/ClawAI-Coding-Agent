import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';

import { z } from 'zod';

import { redactText } from '../core/redaction';
import {
  isSshRemoteOperation,
  sshArguments,
  sshKnownHosts,
  sshRemoteCommand,
} from '../core/ssh-read-command';
import {
  SSH_HOST_ALIAS_PATTERN,
  SSH_HOSTS_FILE_NAME,
  SSH_MAX_LOG_LINES,
  SSH_READ_HOSTS_OPERATION,
  SSH_READ_TOOL_NAME,
  SSH_REMOTE_COMMANDS,
  SSH_SERVICE_PATTERN,
  SSH_TRANSPORT_EXIT_CODE,
} from '../core/ssh-read.constants';

import { loadSshInventory, userOwnedFile } from './ssh-read-inventory-file';
import { runSshProcess } from './ssh-read-process';
import { SSH_READ_INPUT_SCHEMA, SSH_READ_TOOL_DESCRIPTION } from './ssh-read-tool.constants';

import type { ToolDefinition } from '../core/runtime/runtime-tool-contracts';
import type { SshReadRequest } from '../core/ssh-read.types';
import type {
  RuntimeToolExecutionOutput,
  RuntimeToolExecutorPort,
} from '../services/runtime-tool-dispatcher';
import type { SshProcessResult, SshReadToolCall, SshReadToolOptions } from './ssh-read.types';

export const sshReadToolDefinition: ToolDefinition = {
  schemaVersion: '2.0',
  name: SSH_READ_TOOL_NAME,
  version: '1.0.0',
  description: SSH_READ_TOOL_DESCRIPTION,
  operations: [SSH_READ_HOSTS_OPERATION, ...Object.keys(SSH_REMOTE_COMMANDS)],
  riskClasses: ['network'],
  targetIds: ['target:workspace'],
  inputSchema: SSH_READ_INPUT_SCHEMA,
};

const argumentsSchema = z
  .object({
    host: z.string().regex(SSH_HOST_ALIAS_PATTERN).optional(),
    service: z.string().regex(SSH_SERVICE_PATTERN).optional(),
    lines: z.number().int().min(1).max(SSH_MAX_LOG_LINES).optional(),
  })
  .strict();

/** What went wrong, in fixed words: ssh's own text names addresses and key paths. */
function transportFailure(stderr: string): string {
  if (/host key|remote host identification/iu.test(stderr)) {
    return 'The server key does not match the pinned host key. Do not retry; tell the user.';
  }
  if (/permission denied/iu.test(stderr)) {
    return 'The server refused the key. Only an unencrypted key file works; no password is asked.';
  }
  return 'SSH could not connect to the host.';
}

function structuredResult(
  request: SshReadRequest,
  result: SshProcessResult,
): RuntimeToolExecutionOutput {
  if (result.timedOut) throw new Error('The SSH call took too long and was stopped.');
  if (result.exitCode === SSH_TRANSPORT_EXIT_CODE) {
    throw new Error(transportFailure(result.stderr));
  }
  return {
    structured: {
      ok: result.exitCode === 0,
      host: request.host.name,
      operation: request.operation,
      exitCode: result.exitCode,
      stdout: redactText(result.stdout),
      stderr: redactText(result.stderr),
      truncated: result.truncated,
    },
  };
}

/**
 * `ssh.read`: named read-only looks at hosts the user listed. The inventory is
 * read on every call, so switching it off stops a run that already has the tool.
 */
export class SshReadToolExecutor implements RuntimeToolExecutorPort {
  constructor(private readonly options: SshReadToolOptions) {}

  async execute(
    invocation: SshReadToolCall,
    signal?: AbortSignal,
  ): Promise<RuntimeToolExecutionOutput> {
    if (invocation.toolName !== SSH_READ_TOOL_NAME) throw new Error('Unknown SSH tool');
    const { operation } = invocation;
    if (operation !== SSH_READ_HOSTS_OPERATION && !isSshRemoteOperation(operation)) {
      throw new Error('Unknown SSH operation');
    }
    const input = argumentsSchema.parse(invocation.arguments);
    const roots = this.options.workspaceRoots();
    const inventory = await loadSshInventory(this.options.homeDirectory ?? homedir(), roots);
    if (!inventory.enabled) {
      throw new Error('ssh.read is off. The user turns it on in ~/.clawai/ssh-hosts.json.');
    }
    if (!isSshRemoteOperation(operation)) {
      const hosts = inventory.hosts.map(({ name, services }) => ({
        name,
        services: [...services],
      }));
      return { structured: { hosts } };
    }
    const host = inventory.hosts.find((candidate) => candidate.name === input.host);
    if (host === undefined) {
      throw new Error('Unknown host. Use operation "hosts" for the names the user listed.');
    }
    const command = sshRemoteCommand(host, operation, input.service, input.lines);
    await userOwnedFile(host.identityFile, roots, 'SSH identity file');
    return this.connect({ host, operation, command }, signal, roots);
  }

  /** The pinned keys are written to a private file that lives only for this call. */
  private async connect(
    request: SshReadRequest,
    signal: AbortSignal | undefined,
    roots: readonly string[],
  ): Promise<RuntimeToolExecutionOutput> {
    const folder = await mkdtemp(path.join(tmpdir(), 'claw-ssh-'));
    try {
      const knownHosts = path.join(folder, SSH_HOSTS_FILE_NAME);
      await writeFile(knownHosts, sshKnownHosts(request.host), { mode: 0o600 });
      const run = this.options.run ?? runSshProcess;
      const argumentList = sshArguments(request.host, knownHosts, request.command);
      return structuredResult(request, await run(argumentList, signal, roots));
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  }
}
