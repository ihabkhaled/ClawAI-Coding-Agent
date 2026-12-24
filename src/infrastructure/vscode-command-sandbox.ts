import { z } from 'zod';

import { decideCommandSandbox } from '../core/command-sandbox';
import { CommandEgressGate } from '../sdk/command-egress-gate';
import { ConfigurationService } from '../services/configuration-service';
import { userSetting } from '../services/feature-settings';

import { probeCommandSandboxHost, realPath } from './command-sandbox-host-probe';
import { askAfterSandboxBlock, warnUnsandboxed } from './command-sandbox-notice';
import { commandSandboxWorks } from './command-sandbox-trial';

import type {
  CommandSandboxBlockKind,
  CommandSandboxHost,
  CommandSandboxSettings,
} from '../core/command-sandbox.types';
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
  private trial: Promise<void> | undefined;
  private readonly egress = new CommandEgressGate();

  constructor(
    private readonly probe: () => CommandSandboxHost = probeCommandSandboxHost,
    private readonly configuration: ConfigurationService = new ConfigurationService(),
    private readonly onUnsandboxed: () => void = warnUnsandboxed,
    private readonly onBlocked: (kind: CommandSandboxBlockKind) => void = (kind) => {
      void askAfterSandboxBlock(kind);
    },
    private readonly works: (host: CommandSandboxHost) => Promise<boolean> = commandSandboxWorks,
  ) {}

  /** Settings are read per command so a change applies to the next run. */
  bind(workspaceRoot: string): CommandSandboxBinding {
    const settings = this.settings();
    this.host ??= this.probe();
    this.checkOnce(settings);
    const decision = decideCommandSandbox(settings, this.host);
    if (decision.mechanism === 'none' && decision.reason === 'unavailable' && settings.explicit)
      this.onUnsandboxed();
    this.egress.update(settings);
    return {
      plan: { settings, host: this.host, decision },
      workspaceRoot: realPath(workspaceRoot),
      egress: this.egress,
      onBlocked: this.onBlocked,
    };
  }

  /**
   * Under `auto`, runs one real command in the sandbox the host seems to have.
   *
   * A helper that is installed but cannot start (a distribution that blocks the
   * user namespaces bubblewrap needs) would otherwise fail every command. When the
   * trial fails the helper is treated as missing, so `auto` reports `none` and the
   * command runs as it did before the sandbox became the default. The trial runs
   * in the background: a command started before it ends still uses the sandbox.
   * A named mechanism is never downgraded this way, because naming it is a requirement.
   */
  private checkOnce(settings: CommandSandboxSettings): void {
    const host = this.host;
    if (this.trial !== undefined || settings.mode !== 'auto' || host === undefined) return;
    if (!host.bubblewrap && !host.sandboxExec) return;
    this.trial = this.works(host)
      .then((working) => {
        if (!working) this.host = { ...host, bubblewrap: false, sandboxExec: false };
      })
      .catch(() => {
        this.host = { ...host, bubblewrap: false, sandboxExec: false };
      });
  }

  private settings(): CommandSandboxSettings {
    const settings = this.configuration.commandSandbox();
    const deniedHosts = userSetting('commandSandbox.deniedHosts', deniedHostsSchema, ['']);
    return deniedHosts.length === 0 ? settings : { ...settings, deniedHosts };
  }
}
