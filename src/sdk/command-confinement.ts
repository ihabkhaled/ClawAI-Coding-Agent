import {
  commandSandboxReport,
  decideCommandSandbox,
  sandboxRefusesCommand,
} from '../core/command-sandbox';
import { hasDomainRules, usesEgressProxy } from '../core/command-sandbox-egress';
import { wrapForSandbox } from '../core/command-sandbox-wrappers';
import { probeCommandSandboxHost, realPath } from '../infrastructure/command-sandbox-host-probe';

import { CommandEgressGate } from './command-egress-gate';
import { parseCommandEgressRules } from './command-egress-policy';
import { COMMAND_FIXED_ENVIRONMENT } from './command-tool.constants';

import type {
  CommandSandboxHost,
  CommandSandboxMechanism,
  CommandSandboxSettings,
  SandboxEgressRoute,
} from '../core/command-sandbox.types';
import type {
  AgentCommandSandbox,
  AgentCommandSandboxOptions,
  CommandConfinement,
} from './command-confinement.types';

function settingsFrom(options: AgentCommandSandboxOptions): CommandSandboxSettings {
  return {
    mode: options.mode,
    explicit: true,
    dockerImage: options.dockerImage ?? '',
    allowNetwork: options.allowNetwork ?? false,
    allowedHosts: options.allowedHosts ?? [],
    deniedHosts: options.deniedHosts ?? [],
  };
}

/** What is wrong with the options, or undefined. A rule that would do nothing is a mistake too. */
export function commandSandboxProblem(options: AgentCommandSandboxOptions): string | undefined {
  const settings = settingsFrom(options);
  const listed = settings.allowedHosts.length + (settings.deniedHosts ?? []).length;
  if (listed > 0 && !settings.allowNetwork) return 'Host rules need the sandbox network to be on.';
  if (!hasDomainRules(settings)) return undefined;
  const rules = parseCommandEgressRules(settings);
  return typeof rules === 'string' ? rules : undefined;
}

/**
 * The editor's command sandbox for the SDK and the CLI, with the same rules.
 *
 * Asynchronous so the proxy is already listening when the first command starts.
 * Throws a `RangeError` for unusable options, and an error when a named
 * mechanism is missing. `auto` with nothing to use does not throw: `report`
 * says `none`, and the caller must pass that on.
 */
export async function createCommandSandbox(
  options: AgentCommandSandboxOptions,
  probe: () => CommandSandboxHost = probeCommandSandboxHost,
  gate: CommandEgressGate = new CommandEgressGate(),
): Promise<AgentCommandSandbox> {
  const problem = commandSandboxProblem(options);
  if (problem !== undefined) throw new RangeError(problem);
  const settings = settingsFrom(options);
  const host = probe();
  const decision = decideCommandSandbox(settings, host);
  const report = commandSandboxReport({ settings, host, decision });
  if (sandboxRefusesCommand(decision)) throw new Error(`SANDBOX_UNAVAILABLE: ${report.detail}`);
  const { mechanism } = decision;
  if (mechanism === 'none')
    return { report, bind: () => undefined, close: () => Promise.resolve() };
  gate.update(settings);
  const route = usesEgressProxy(mechanism, settings) ? await gate.route(mechanism) : undefined;
  return {
    report,
    bind: (workspaceRoot) => confinement({ mechanism, settings, host, route, workspaceRoot }),
    close: () => gate.close(),
  };
}

function confinement(input: {
  readonly mechanism: CommandSandboxMechanism;
  readonly settings: CommandSandboxSettings;
  readonly host: CommandSandboxHost;
  readonly route: SandboxEgressRoute | undefined;
  readonly workspaceRoot: string;
}): CommandConfinement {
  const { mechanism, settings, host, route } = input;
  const workspaceRoot = realPath(input.workspaceRoot);
  const contained = mechanism === 'docker';
  return {
    needsHostFile: !contained,
    wrap: (request) => {
      const wrapped = wrapForSandbox(
        mechanism,
        {
          executable: contained ? request.name : (request.file ?? request.name),
          arguments: request.arguments,
          cwd: realPath(request.cwd),
          workspaceRoot,
          // Only the non-interactive settings cross into a container, never a secret:
          // `docker run --env` would show it in the process list.
          declaredEnvironment: COMMAND_FIXED_ENVIRONMENT,
        },
        host,
        settings,
        route,
      );
      return {
        executable: wrapped.executable,
        arguments: wrapped.arguments,
        environment: { ...request.environment, ...wrapped.environment },
      };
    },
  };
}
