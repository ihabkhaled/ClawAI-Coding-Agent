import { PluginFailure } from '../core/plugin-failure';
import { startEgressProxy } from '../sdk/browser-egress-proxy';

import { runMarketplaceGit } from './plugin-git-command';
import { approvePublicUrl } from './plugin-network-guard';

import type { BrowserEgressDecision, BrowserEgressTarget } from '../sdk/browser-egress.types';
import type { GitTransport } from './plugin-git-pinning.types';
import type { PluginNetworkOptions } from './plugin-network-guard.types';

/** Only https can be held to an address: it is what git sends through an http proxy. */
const PINNED_ENVIRONMENT: Readonly<Record<string, string>> = { GIT_ALLOW_PROTOCOL: 'https' };

/** git follows no redirect, so the judged host stays the only host. */
const NO_REDIRECTS: readonly string[] = ['-c', 'http.followRedirects=false'];

const unpinnable = (why: string): PluginFailure => new PluginFailure('invalid-source', why);

/** One config value as git would use it for this clone; empty when unset. */
async function configured(args: readonly string[], base: string): Promise<string> {
  const result = await runMarketplaceGit(args, base);
  if (result.exitCode === 0) return result.stdout.trim();
  if (result.exitCode === 1) return '';
  throw unpinnable('the git proxy configuration could not be read');
}

/** The URL git will really contact, after the user's own `url.<base>.insteadOf`. */
async function effectiveUrl(url: string, base: string): Promise<string> {
  const result = await runMarketplaceGit(['ls-remote', '--get-url', url], base);
  const rewritten = result.stdout.trim();
  if (result.exitCode !== 0 || !rewritten.startsWith('https://')) {
    throw unpinnable('git would not use https for this source');
  }
  return rewritten;
}

/** The proxy the user's own git configuration names for this clone, if any. */
async function userProxy(url: string, base: string): Promise<string> {
  return (
    (await configured(['config', '--get-urlmatch', 'http.proxy', url], base)) ||
    (await configured(['config', '--get', 'remote.origin.proxy'], base))
  );
}

function decideFor(network: PluginNetworkOptions, onPrivate: () => void) {
  return async ({ host, port }: BrowserEgressTarget): Promise<BrowserEgressDecision> => {
    try {
      const pin = await approvePublicUrl(`https://${host}:${String(port)}/`, network);
      const [address] = pin?.addresses ?? [];
      if (address === undefined) return { refused: 'no approved address' };
      return { address, addresses: pin?.addresses ?? [] };
    } catch (error: unknown) {
      if (error instanceof PluginFailure && error.code === 'invalid-source') onPrivate();
      return { refused: 'the plugin source check refused this host' };
    }
  };
}

/**
 * Sends git through the same egress proxy the browsers use. Git resolves
 * nothing: it asks the proxy for a tunnel to the host name, the proxy judges
 * that name and dials the address it judged, and TLS runs end to end, so git
 * still verifies the certificate against the name.
 *
 * The proxy setting is read back from git before the clone. A configuration
 * that would still win over it means no clone.
 */
async function pinThroughEgress(
  url: string,
  base: string,
  network: PluginNetworkOptions,
): Promise<GitTransport> {
  let sawPrivate = false;
  const proxy = await startEgressProxy({
    allowHosts: [],
    onRefused: () => undefined,
    decide: decideFor(network, () => {
      sawPrivate = true;
    }),
  });
  const flags = [
    ...NO_REDIRECTS,
    ...['http.proxy', `http.${url}.proxy`, 'remote.origin.proxy'].flatMap((key) => [
      '-c',
      `${key}=${proxy.server}`,
    ]),
    '-c',
    'clone.defaultRemoteName=origin',
  ];
  try {
    const used = await configured([...flags, 'config', '--get-urlmatch', 'http.proxy', url], base);
    if (used !== proxy.server) throw unpinnable('git would not use the pinning proxy');
  } catch (error: unknown) {
    await proxy.close();
    throw error;
  }
  return {
    arguments: flags,
    // Large-file downloads are a second client with its own routing: left out.
    environment: { ...PINNED_ENVIRONMENT, GIT_LFS_SKIP_SMUDGE: '1' },
    refusedPrivateAddress: () => sawPrivate,
    close: proxy.close,
  };
}

/**
 * How git must be run so that it reaches only what was judged.
 *
 * Opted into private sources: git runs as the user set it up. A proxy in the
 * user's git configuration: git keeps using it, and the proxy resolves the name,
 * so there is nothing here to pin. Otherwise git is pinned, or not run.
 */
export async function gitTransport(
  url: string,
  base: string,
  network: PluginNetworkOptions,
): Promise<GitTransport> {
  const unchanged = {
    refusedPrivateAddress: () => false,
    close: () => Promise.resolve(),
  };
  if (network.allowPrivate === true) return { arguments: [], environment: {}, ...unchanged };
  const target = await effectiveUrl(url, base);
  await approvePublicUrl(target, network);
  if ((await userProxy(target, base)) !== '') {
    return { arguments: NO_REDIRECTS, environment: PINNED_ENVIRONMENT, ...unchanged };
  }
  return pinThroughEgress(target, base, network);
}
