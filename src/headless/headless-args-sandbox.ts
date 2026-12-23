import { COMMAND_SANDBOX_MODES } from '../core/command-sandbox.constants';
import { commandSandboxProblem } from '../sdk/command-confinement';

import { splitPatterns } from './headless-args-extras';

import type { HeadlessInvocation } from './headless-args.types';

type SandboxFlags = Pick<HeadlessInvocation, 'sandbox'>;

/**
 * `--sandbox` and its companions, validated.
 *
 * Naming a host is the request for that much network, so a host rule turns the
 * network on. A companion without `--sandbox` is a mistake named here: it reads
 * like a restriction, and nothing would apply it.
 */
export function checkedSandbox(
  values: ReadonlyMap<string, readonly string[]>,
  flags: ReadonlySet<string>,
): SandboxFlags | string {
  const named = values.get('sandbox')?.at(-1);
  const dockerImage = values.get('sandboxImage')?.at(-1);
  const allowedHosts = splitPatterns(values.get('sandboxAllowHost'));
  const deniedHosts = splitPatterns(values.get('sandboxDenyHost'));
  const mode = COMMAND_SANDBOX_MODES.find((candidate) => candidate === (named ?? 'off'));
  if (mode === undefined) return `--sandbox must be one of ${COMMAND_SANDBOX_MODES.join(', ')}.`;
  const hosts = values.has('sandboxAllowHost') || values.has('sandboxDenyHost');
  const allowNetwork = flags.has('--sandbox-allow-network') || hosts;
  if (mode === 'off') {
    return allowNetwork || dockerImage !== undefined
      ? 'The --sandbox-* flags need --sandbox (auto, bubblewrap, seatbelt or docker).'
      : {};
  }
  if (hosts && allowedHosts.length + deniedHosts.length === 0) {
    return '--sandbox-allow-host and --sandbox-deny-host need a host name.';
  }
  const sandbox = { mode, dockerImage, allowNetwork, allowedHosts, deniedHosts };
  const problem = commandSandboxProblem(sandbox);
  return problem === undefined
    ? { sandbox }
    : `--sandbox-allow-host/--sandbox-deny-host: ${problem}`;
}
