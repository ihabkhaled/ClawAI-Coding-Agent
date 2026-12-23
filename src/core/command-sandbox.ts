import { hasDomainRules, usesEgressProxy } from './command-sandbox-egress';

import type {
  CommandSandboxDecision,
  CommandSandboxHost,
  CommandSandboxMechanism,
  CommandSandboxPlan,
  CommandSandboxReport,
  CommandSandboxSettings,
} from './command-sandbox.types';

function mechanismAvailable(
  mechanism: CommandSandboxMechanism,
  settings: CommandSandboxSettings,
  host: CommandSandboxHost,
): boolean {
  if (mechanism === 'bubblewrap') return host.platform === 'linux' && host.bubblewrap;
  if (mechanism === 'seatbelt') return host.platform === 'darwin' && host.sandboxExec;
  return host.docker && settings.dockerImage.trim().length > 0;
}

/** Strongest first: an OS sandbox needs no image and keeps the host toolchain. */
const AUTO_ORDER: readonly CommandSandboxMechanism[] = ['bubblewrap', 'seatbelt', 'docker'];

/**
 * Which mechanism confines the next command, or why none does.
 *
 * Windows has no entry. Job objects contain a process tree but jail neither the
 * filesystem nor the network, and Node cannot create an AppContainer, so on
 * Windows the only real sandbox is a container — and `auto` says `none` rather
 * than dressing containment up as isolation.
 */
export function decideCommandSandbox(
  settings: CommandSandboxSettings,
  host: CommandSandboxHost,
): CommandSandboxDecision {
  if (settings.mode === 'off') return { mechanism: 'none', reason: 'disabled' };
  if (settings.mode === 'auto') {
    const chosen = AUTO_ORDER.find((mechanism) => mechanismAvailable(mechanism, settings, host));
    return chosen === undefined
      ? { mechanism: 'none', reason: 'unavailable' }
      : { mechanism: chosen };
  }
  return mechanismAvailable(settings.mode, settings, host)
    ? { mechanism: settings.mode }
    : { mechanism: 'none', reason: 'required-unavailable' };
}

const NONE_DETAIL = {
  disabled:
    'Command sandbox is off (clawAI.commandSandbox.mode). The command is bounded but runs with your own permissions.',
  unavailable:
    'No sandbox mechanism on this host (no bubblewrap, no sandbox-exec, no docker image configured). The command is bounded but runs with your own permissions.',
  'required-unavailable':
    'The configured sandbox mechanism is not available on this host, so the command was refused.',
} as const;

const MECHANISM_DETAIL: Readonly<Record<CommandSandboxMechanism, string>> = {
  bubblewrap:
    'bubblewrap: the command can change files only in the workspace (which includes .git and .vscode) and a private temp folder. Saved logins in known folders (ssh, aws, gpg, kube, docker, gcloud, gh, npm, git) are hidden, but every other file you can read it can read too, such as .env files and shell history. Own process space.',
  seatbelt:
    'sandbox-exec: the command can change files only in the workspace (which includes .git and .vscode) and temp folders. Saved logins in known folders are unreadable, but every other file you can read it can read too.',
  docker:
    'docker: only the workspace folder is shared, so your home folder and its keys are not there. Files written anywhere else are thrown away with the container. All capabilities dropped, no new privileges, process limit.',
};

export function commandSandboxReport(plan: CommandSandboxPlan): CommandSandboxReport {
  const { decision, settings } = plan;
  if (decision.mechanism === 'none') {
    return {
      sandbox: 'none',
      filesystem: 'unconfined',
      network: 'on',
      detail: NONE_DETAIL[decision.reason],
    };
  }
  return {
    sandbox: decision.mechanism,
    filesystem: 'workspace',
    network: networkState(decision.mechanism, settings),
    detail: MECHANISM_DETAIL[decision.mechanism] + networkDetail(decision.mechanism, settings),
  };
}

function networkState(
  mechanism: CommandSandboxMechanism,
  settings: CommandSandboxSettings,
): CommandSandboxReport['network'] {
  if (usesEgressProxy(mechanism, settings)) return 'listed-hosts';
  return settings.allowNetwork && !hasDomainRules(settings) ? 'on' : 'off';
}

/** What a reader must know about the network beyond on or off, or nothing. */
function networkDetail(
  mechanism: CommandSandboxMechanism,
  settings: CommandSandboxSettings,
): string {
  if (usesEgressProxy(mechanism, settings))
    return ' The only way out is a local proxy that applies the allowed and denied hosts; private and metadata addresses are always refused, and programs that ignore HTTPS_PROXY have no network.';
  if (hasDomainRules(settings))
    return ' Domain rules cannot be enforced for docker, so the container has no network.';
  if (settings.allowNetwork)
    return mechanism === 'bubblewrap'
      ? ' No domain rules are set, so the network is fully open, including programs listening on this computer.'
      : ' No domain rules are set, so the network is fully open.';
  return mechanism === 'bubblewrap'
    ? ' No network, and sockets under /run (Docker, SSH agent) are hidden; sockets in other folders can still be reached.'
    : '';
}

/** A named mechanism the host lacks must stop the command, not downgrade it. */
export function sandboxRefusesCommand(decision: CommandSandboxDecision): boolean {
  return decision.mechanism === 'none' && decision.reason === 'required-unavailable';
}
