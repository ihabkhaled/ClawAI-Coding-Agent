import {
  SANDBOX_RELAY_PORT,
  SANDBOX_RELAY_SOURCE,
  SANDBOX_RUNTIME_DIRECTORY,
  SANDBOX_RUNTIME_PROGRAMS,
} from './command-sandbox.constants';

import type {
  CommandSandboxLaunch,
  CommandSandboxMechanism,
  CommandSandboxSettings,
  SandboxEgressRoute,
} from './command-sandbox.types';

type SocketRoute = Extract<SandboxEgressRoute, { kind: 'socket' }>;

/** Whether the user wrote any domain rule for a sandbox that may use the network. */
export function hasDomainRules(settings: CommandSandboxSettings): boolean {
  return (
    settings.allowNetwork &&
    (settings.allowedHosts.length > 0 || (settings.deniedHosts ?? []).length > 0)
  );
}

/** Whether the sandbox gets the host's network, unfiltered. Any domain rule ends that. */
export function hasOpenNetwork(settings: CommandSandboxSettings): boolean {
  return settings.allowNetwork && !hasDomainRules(settings);
}

/**
 * Whether this mechanism can hold a command to the egress proxy.
 *
 * Docker cannot yet: a container on a bridge reaches any address directly, and
 * one with no network has no way to a proxy on the host that works on every
 * platform. So domain rules leave a container with no network at all.
 */
export function usesEgressProxy(
  mechanism: CommandSandboxMechanism,
  settings: CommandSandboxSettings,
): boolean {
  return mechanism !== 'docker' && hasDomainRules(settings);
}

/** Tells ordinary programs where the proxy is. One that ignores this simply has no network. */
export function egressEnvironment(route: SandboxEgressRoute): Record<string, string> {
  const port = route.kind === 'loopback' ? route.port : SANDBOX_RELAY_PORT;
  const proxy = `http://127.0.0.1:${String(port)}`;
  const local = 'localhost,127.0.0.1,::1';
  return {
    HTTP_PROXY: proxy,
    HTTPS_PROXY: proxy,
    ALL_PROXY: proxy,
    NO_PROXY: local,
    http_proxy: proxy,
    https_proxy: proxy,
    all_proxy: proxy,
    no_proxy: local,
    NODE_USE_ENV_PROXY: '1',
  };
}

/** Bubblewrap mounts that hide the host's sockets. They come before the workspace bind. */
export function runtimeDirectoryMask(): string[] {
  return [
    '--tmpfs',
    SANDBOX_RUNTIME_DIRECTORY,
    '--ro-bind-try',
    SANDBOX_RUNTIME_PROGRAMS,
    SANDBOX_RUNTIME_PROGRAMS,
  ];
}

/** Bubblewrap arguments that show the relay the proxy's socket. They come after every other mount. */
export function relayMount(route: SocketRoute): string[] {
  return [
    '--ro-bind',
    route.directory,
    route.directory,
    // The editor's own executable is Electron; this makes it behave as Node.
    '--setenv',
    'ELECTRON_RUN_AS_NODE',
    '1',
  ];
}

/** The command, started by the relay. */
export function relayCommand(route: SocketRoute, launch: CommandSandboxLaunch): string[] {
  return [
    route.relayExecutable,
    '-e',
    SANDBOX_RELAY_SOURCE,
    '--',
    route.socketPath,
    String(SANDBOX_RELAY_PORT),
    launch.executable,
    ...launch.arguments,
  ];
}
