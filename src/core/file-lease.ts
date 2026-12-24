import type { FileTransactionOperation } from './file-transaction';

// invariant(safety): bounds memory if a run never releases its leases.
export const MAX_FILE_LEASES = 4096;

export type LeaseResult = 'granted' | { readonly held: true; readonly owner: string };

/** "./a.ts", "a\\b.ts" and "a//b.ts" are the same file; compare exactly after that. */
export function normalizeLeasePath(path: string): string {
  const parts = path
    .replaceAll('\\', '/')
    .split('/')
    .filter((part) => part !== '' && part !== '.');
  return parts.join('/');
}

export function leaseRefusalMessage(path: string, _owner?: string): string {
  return `${path} is being edited by another conversation. Wait for it to finish, then try again.`;
}

/** Which conversation (run) is writing which file, so two runs never overwrite each other. */
export class FileLeaseService {
  private readonly owners = new Map<string, string>();

  /**
   * `isActive` says whether a run still exists. A lease of a run that is gone
   * (a sub-agent that never reported its end) is taken over instead of blocking.
   * `ownerOf` names the conversation behind a helper agent's own run id, so a helper may
   * edit what its conversation already edited.
   */
  constructor(
    private readonly isActive?: (runId: string) => boolean,
    private readonly ownerRun: (runId: string) => string = (runId) => runId,
  ) {}

  /** The run a lease is written under. */
  holderOf(runId: string): string {
    return this.ownerRun(runId);
  }

  acquire(runId: string, path: string): LeaseResult {
    const key = normalizeLeasePath(path);
    const owner = this.owners.get(key);
    if (owner === runId) return 'granted';
    if (owner !== undefined && this.isActive?.(owner) !== false) return { held: true, owner };
    if (owner === undefined && this.owners.size >= MAX_FILE_LEASES) {
      throw new Error(`Too many files are being edited at once (limit ${String(MAX_FILE_LEASES)})`);
    }
    this.owners.set(key, runId);
    return 'granted';
  }

  release(runId: string): void {
    for (const [key, owner] of this.owners) if (owner === runId) this.owners.delete(key);
  }

  releasePath(runId: string, path: string): void {
    const key = normalizeLeasePath(path);
    if (this.owners.get(key) === runId) this.owners.delete(key);
  }

  ownerOf(path: string): string | undefined {
    return this.owners.get(normalizeLeasePath(path));
  }

  leasesOf(runId: string): string[] {
    return [...this.owners].filter(([, owner]) => owner === runId).map(([key]) => key);
  }
}

/** Every path an operation writes; a rename or a copy writes both ends, a delete the one. */
function writtenPaths(operation: FileTransactionOperation): string[] {
  const own = `${operation.rootKey}/${operation.path}`;
  if (operation.kind === 'rename' || operation.kind === 'copy') {
    return [own, `${operation.rootKey}/${operation.destination}`];
  }
  return [own];
}

/**
 * Takes a lease on every file the operations write, all or nothing.
 *
 * Returns undefined when all were granted (the leases stay until the run ends),
 * otherwise frees what this call took and returns the reason, in plain English.
 */
export function leaseOperations(
  service: FileLeaseService,
  requestedBy: string,
  operations: readonly FileTransactionOperation[],
): string | undefined {
  const runId = service.holderOf(requestedBy);
  const taken: string[] = [];
  for (const operation of operations) {
    for (const path of writtenPaths(operation)) {
      const already = service.ownerOf(path) === runId;
      const result = service.acquire(runId, path);
      if (result === 'granted') {
        if (!already) taken.push(path);
        continue;
      }
      for (const key of taken) service.releasePath(runId, key);
      return leaseRefusalMessage(operation.path, result.owner);
    }
  }
  return undefined;
}
