import { mkdir, rm } from 'node:fs/promises';
import path from 'node:path';

import { PluginFailure } from '../core/plugin-failure';
import { gitCloneArguments, gitCloneFolderName } from '../core/plugin-git-marketplace';

import { runMarketplaceGit } from './plugin-git-command';
import { gitTransport } from './plugin-git-pinning';
import { assertPublicUrl } from './plugin-network-guard';

import type { GitMarketplaceLocation } from '../core/plugin-marketplace.types';
import type { PluginNetworkOptions } from './plugin-network-guard.types';

/**
 * Clones a git marketplace, shallowly and afresh, under `base`.
 *
 * Every open replaces the previous clone, so the catalog is always the ref's
 * current content and never a stale checkout. A host that is, or resolves to, a
 * private address is refused before git runs, unless the user opted in, and git
 * is then held to the addresses that were judged (see `gitTransport`).
 */
export async function cloneGitMarketplace(
  base: string,
  location: GitMarketplaceLocation,
  network: PluginNetworkOptions = {},
): Promise<string> {
  await assertPublicUrl(location.url, network);
  const target = path.join(base, gitCloneFolderName(location));
  await mkdir(base, { recursive: true });
  const transport = await gitTransport(location.url, base, network);
  try {
    await rm(target, { recursive: true, force: true });
    const result = await runMarketplaceGit(
      [...transport.arguments, ...gitCloneArguments(location, target)],
      base,
      transport.environment,
    );
    if (result.exitCode !== 0 || result.timedOut) {
      await rm(target, { recursive: true, force: true });
      throw transport.refusedPrivateAddress()
        ? new PluginFailure('invalid-source', 'private address')
        : new PluginFailure('unreachable', location.url);
    }
    return target;
  } finally {
    await transport.close();
  }
}
