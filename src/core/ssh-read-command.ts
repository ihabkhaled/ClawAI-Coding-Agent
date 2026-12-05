import {
  SSH_DEFAULT_LOG_LINES,
  SSH_FIXED_ARGUMENTS,
  SSH_REMOTE_COMMANDS,
  SSH_UNSAFE_PATH_PATTERN,
} from './ssh-read.constants';

import type { SshHost, SshRemoteOperation } from './ssh-read.types';

export function isSshRemoteOperation(operation: string): operation is SshRemoteOperation {
  return Object.hasOwn(SSH_REMOTE_COMMANDS, operation);
}

function listedService(host: SshHost, service: string | undefined): string {
  if (service !== undefined && host.services.includes(service)) return service;
  const listed = host.services.join(', ') || 'none';
  throw new Error(
    `service must be one the user listed for ${host.name} in the SSH inventory: ${listed}.`,
  );
}

/** The one remote command a named operation means. Refuses arguments it does not take. */
export function sshRemoteCommand(
  host: SshHost,
  operation: SshRemoteOperation,
  service: string | undefined,
  lines: number | undefined,
): string {
  const template: string = SSH_REMOTE_COMMANDS[operation];
  const takesService = template.includes('{service}');
  if (!takesService && service !== undefined) throw new Error(`${operation} takes no service.`);
  if (!template.includes('{lines}') && lines !== undefined) {
    throw new Error(`${operation} takes no lines.`);
  }
  if (!takesService) return template;
  // `{lines}` first: a unit name cannot hold braces, so no value can fill a second hole.
  return template
    .replace('{lines}', String(lines ?? SSH_DEFAULT_LOG_LINES))
    .replace('{service}', listedService(host, service));
}

/** The name the pinned keys are filed under, whatever address or port is dialled. */
function keyAlias(host: SshHost): string {
  return `claw-${host.name}`;
}

export function sshKnownHosts(host: SshHost): string {
  return host.hostKeys.map((key) => `${keyAlias(host)} ${key}\n`).join('');
}

function hostKeyAlgorithms(host: SshHost): string {
  const types = host.hostKeys.map((key) => key.slice(0, key.indexOf(' ')));
  const algorithms = types.flatMap((type) =>
    type === 'ssh-rsa' ? ['rsa-sha2-512', 'rsa-sha2-256'] : [type],
  );
  return [...new Set(algorithms)].join(',');
}

/** A file path as an `-o` value: quoted, with forward slashes, with nothing ssh would expand. */
function pathOption(name: string, value: string): string {
  if (SSH_UNSAFE_PATH_PATTERN.test(value)) {
    throw new Error(`${name} path holds a character ssh would expand.`);
  }
  return `${name}="${value.replaceAll('\\', '/')}"`;
}

/**
 * The whole argument list of one connection. `--` ends the options, so neither
 * the address nor the command can be read as one. The key is given with
 * `-o IdentityFile` so ssh's default key files are never tried.
 */
export function sshArguments(
  host: SshHost,
  knownHostsFile: string,
  command: string,
): readonly string[] {
  return [
    ...SSH_FIXED_ARGUMENTS,
    '-o',
    pathOption('UserKnownHostsFile', knownHostsFile),
    '-o',
    pathOption('IdentityFile', host.identityFile),
    '-o',
    `HostKeyAlias=${keyAlias(host)}`,
    '-o',
    `HostKeyAlgorithms=${hostKeyAlgorithms(host)}`,
    '-p',
    String(host.port),
    '-l',
    host.user,
    '--',
    host.hostname,
    command,
  ];
}
