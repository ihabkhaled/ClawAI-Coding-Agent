import { buildFileAgentCatalog } from '../core/file-agent';

import type { FileAgentCatalog, FileAgentSourcePort } from '../core/file-agent.types';

/**
 * The project's file-defined sub-agents, read fresh for each task. An untrusted
 * workspace contributes none, and its folder is not even listed.
 */
export class FileAgentCatalogService {
  constructor(
    private readonly source: FileAgentSourcePort,
    private readonly trusted: () => boolean,
  ) {}

  async load(): Promise<FileAgentCatalog> {
    if (!this.trusted()) return buildFileAgentCatalog([]);
    const listing = await this.source.list();
    return buildFileAgentCatalog(listing.files, listing.unreadable);
  }
}
