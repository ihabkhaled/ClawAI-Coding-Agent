import { z } from 'zod';

import { decideCommandSandbox } from '../core/command-sandbox';
import { CommandEgressGate } from '../sdk/command-egress-gate';
import { ConfigurationService } from '../services/configuration-service';
import { userSetting } from '../services/feature-settings';

import { probeCommandSandboxHost, realPath } from './command-sandbox-host-probe';
import { warnUnsandboxed } from './command-sandbox-notice';

import type { CommandSandboxHost, CommandSandboxSettings } from '../core/command-sandbox.types';
import type { CommandSandboxBinding, CommandSandboxPort } from './command-launch-plan.types';

/**
 * The deny list, never quietly shortened. An entry that is not text becomes an
 * empty rule, which the rule parser rejects, and a rejected rule refuses every
 * connection: a deny list the user got wrong must not read as no deny list.
 */
const deniedHostsSchema = z.unknown().transform((value): readonly string[] => {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) return [''];
  return value.map((entry: unknown) => (typeof entry === 'string' ? entry : ''));
});

export class VscodeCommandSandbox implements CommandSandboxPort {
  private host: CommandSandboxHost | undefined;
  private readonly egress = new CommandEgressGate();

  constructor(
    private readonly probe: () => CommandSandboxHost = probeCommandSandboxHost,
    private readonly configuration: ConfigurationService = new ConfigurationService(),
    private readonly onUnsandboxed: () => void = warnUnsandboxed,
  ) {}

  /** Settings are read per command so a change applies to the next run. */
  bind(workspaceRoot: string): CommandSandboxBinding {
    const settings = this.settings();
    this.host ??= this.probe();
    const decision = decideCommandSandbox(settings, this.host);
    if (decision.mechanism === 'none' && decision.reason === 'unavailable') this.onUnsandboxed();
    this.egress.update(settings);
    return {
      plan: { settings, host: this.host, decision },
      workspaceRoot: realPath(workspaceRoot),
      egress: this.egress,
    };
  }

  private settings(): CommandSandboxSettings {
    const settings = this.configuration.commandSandbox();
    const deniedHosts = userSetting('commandSandbox.deniedHosts', deniedHostsSchema, ['']);
    return deniedHosts.length === 0 ? settings : { ...settings, deniedHosts };
  }
}
