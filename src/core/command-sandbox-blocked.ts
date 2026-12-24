import type {
  CommandSandboxBlock,
  CommandSandboxBlockKind,
  CommandSandboxReport,
} from './command-sandbox.types';

const NETWORK_FAILURE =
  /(could not resolve host|temporary failure in name resolution|name or service not known|getaddrinfo (?:enotfound|eai_again)|\b(?:enotfound|eai_again|enetunreach)\b|network is unreachable|no route to host|failed to connect to|unable to access 'https?:|connection refused)/i;
const WRITE_FAILURE = /(read-only file system|\berofs\b)/i;
const START_FAILURE =
  /(bwrap: (?:creating new namespace|setting up uid map|no permissions|can't|unshare)|sandbox-exec: |cannot connect to the docker daemon|docker: error response from daemon)/i;

const NOTES: Readonly<Record<CommandSandboxBlockKind, string>> = {
  network:
    'This failure matches the command sandbox keeping the network off, which is its default. The command did not run outside the sandbox and will not. Do not try another way around it. Tell the user what failed and why. They have been asked whether to allow network access (setting clawAI.commandSandbox.allowNetwork, optionally limited by clawAI.commandSandbox.allowedHosts); only they can change it.',
  write:
    'This failure matches the command sandbox refusing a write outside the workspace and temporary folders. The command did not run outside the sandbox and will not. Do not try another way around it. Tell the user what failed and why. They have been asked whether to turn the sandbox off (setting clawAI.commandSandbox.mode); only they can change it.',
  start:
    'This failure matches the command sandbox itself not starting on this computer, so the command did not run. Tell the user. They have been asked whether to turn the sandbox off (setting clawAI.commandSandbox.mode); only they can change it. Do not run the command another way.',
};

/**
 * Whether a failed command looks like the sandbox's doing, and the note that
 * tells the model so.
 *
 * Only a failure is examined, and only for a sandbox that really confined the
 * command; `none` never blames a sandbox. The match is on the program's own
 * error text, so it can miss a tool with unusual messages: a miss only means no
 * extra note, never a command run outside the sandbox.
 */
export function detectSandboxBlock(
  report: CommandSandboxReport,
  exitCode: number | null,
  output: string,
): CommandSandboxBlock | undefined {
  if (report.sandbox === 'none' || exitCode === 0) return undefined;
  const kind = blockKind(report, output);
  return kind === undefined ? undefined : { kind, note: NOTES[kind] };
}

function blockKind(
  report: CommandSandboxReport,
  output: string,
): CommandSandboxBlockKind | undefined {
  if (START_FAILURE.test(output)) return 'start';
  if (report.network === 'off' && NETWORK_FAILURE.test(output)) return 'network';
  if (report.filesystem === 'workspace' && WRITE_FAILURE.test(output)) return 'write';
  return undefined;
}
