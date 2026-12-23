import { existsSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { systemBrowserResolver } from './browser-egress-policy';
import { startEgressProxy } from './browser-egress-proxy';
import { commandEgressDecision, parseCommandEgressRules } from './command-egress-policy';
import {
  COMMAND_EGRESS_DIRECTORY_PREFIX,
  COMMAND_EGRESS_MAX_REFUSALS,
  COMMAND_EGRESS_REFUSAL_CHARS,
  COMMAND_EGRESS_REPORTED_REFUSALS,
  COMMAND_EGRESS_SOCKET_NAME,
} from './command-egress.constants';

import type {
  CommandEgressPort,
  CommandSandboxMechanism,
  CommandSandboxSettings,
  SandboxEgressRoute,
} from '../core/command-sandbox.types';
import type { BrowserEgressProxy } from './browser-egress.types';
import type {
  CommandEgressGateOptions,
  CommandEgressRules,
  RunningEgressProxy,
} from './command-egress.types';

/** The route of a proxy that is up, unless a temp cleaner removed its socket. */
async function usableRoute(
  running: Promise<RunningEgressProxy>,
): Promise<SandboxEgressRoute | undefined> {
  try {
    const { route } = await running;
    return route.kind === 'loopback' || existsSync(route.socketPath) ? route : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The one proxy sandboxed commands reach the network through.
 *
 * It is the browser's egress proxy with the domain rules as its judge. It runs
 * in this process, outside the sandbox, and the sandbox leaves the command no
 * other way out, so a command cannot opt out by ignoring its environment.
 * Started on first use. The rules are read on every connection, so tightening
 * them also applies to a command that is already running.
 */
export class CommandEgressGate implements CommandEgressPort {
  private rules: CommandEgressRules | string = 'The sandbox has no network.';
  private running: Promise<RunningEgressProxy> | undefined;
  private readonly refusals: { readonly at: number; readonly reason: string }[] = [];

  public constructor(private readonly options: CommandEgressGateOptions = {}) {}

  public update(settings: CommandSandboxSettings): void {
    this.rules = parseCommandEgressRules(settings);
  }

  public async route(mechanism: CommandSandboxMechanism): Promise<SandboxEgressRoute> {
    if (mechanism === 'docker')
      throw new Error('SANDBOX_EGRESS_UNAVAILABLE: docker cannot be held to domain rules.');
    const existing = this.running;
    if (existing !== undefined) {
      const usable = await usableRoute(existing);
      if (usable !== undefined) return usable;
      if (this.running === existing) await this.close();
    }
    // No await before this line on the first call, so two commands share one proxy.
    const starting = (this.running ??= this.start(mechanism));
    try {
      return (await starting).route;
    } catch (error) {
      if (this.running === starting) this.running = undefined;
      const reason = error instanceof Error ? error.message : 'unknown error';
      throw new Error(`SANDBOX_EGRESS_UNAVAILABLE: the domain proxy did not start (${reason}).`, {
        cause: error,
      });
    }
  }

  public refusedSince(since: number): readonly string[] {
    const reasons = this.refusals.filter((entry) => entry.at >= since).map((entry) => entry.reason);
    return [...new Set(reasons)].slice(-COMMAND_EGRESS_REPORTED_REFUSALS);
  }

  public async close(): Promise<void> {
    const { running } = this;
    this.running = undefined;
    if (running === undefined) return;
    try {
      const { proxy, removeFiles } = await running;
      await proxy.close();
      removeFiles();
    } catch {
      // It never started, so there is nothing to stop.
    }
  }

  private start(
    mechanism: Exclude<CommandSandboxMechanism, 'docker'>,
  ): Promise<RunningEgressProxy> {
    return mechanism === 'bubblewrap' ? this.startOnSocket() : this.startOnPort();
  }

  private async startOnPort(): Promise<RunningEgressProxy> {
    const proxy = await this.listen();
    return {
      proxy,
      route: { kind: 'loopback', port: Number(new URL(proxy.server).port) },
      removeFiles: () => undefined,
    };
  }

  /** The directory is created private to this user, and holds nothing but the socket. */
  private async startOnSocket(): Promise<RunningEgressProxy> {
    const parent = realpathSync(this.options.temporaryDirectory ?? tmpdir());
    const directory = mkdtempSync(path.join(parent, COMMAND_EGRESS_DIRECTORY_PREFIX));
    const remove = (): void => {
      rmSync(directory, { recursive: true, force: true });
    };
    const socketPath = path.join(directory, COMMAND_EGRESS_SOCKET_NAME);
    try {
      const proxy = await this.listen(socketPath);
      process.once('exit', remove);
      return {
        proxy,
        route: {
          kind: 'socket',
          directory,
          socketPath,
          relayExecutable: this.options.relayExecutable ?? process.execPath,
        },
        removeFiles: () => {
          process.off('exit', remove);
          remove();
        },
      };
    } catch (error) {
      remove();
      throw error;
    }
  }

  private listen(socketPath?: string): Promise<BrowserEgressProxy> {
    const resolve = this.options.resolve ?? systemBrowserResolver;
    return startEgressProxy({
      allowHosts: [],
      decide: (target) => commandEgressDecision(target, this.rules, resolve),
      onRefused: (reason) => {
        this.refusals.push({
          at: Date.now(),
          reason: reason.slice(0, COMMAND_EGRESS_REFUSAL_CHARS),
        });
        if (this.refusals.length > COMMAND_EGRESS_MAX_REFUSALS) this.refusals.shift();
      },
      socketPath,
      unref: true,
    });
  }
}
