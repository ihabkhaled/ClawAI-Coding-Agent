import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, relative, resolve } from 'node:path';

import type { BrowserEvidenceStoreFilePort } from '../services/browser-evidence-store.types';

/**
 * The evidence store's files, all inside the browser artifact root.
 *
 * Reports name their own files, so every path is resolved and refused when it
 * leaves the root. A missing root or file is an ordinary answer: the agent may
 * never have opened a browser on this computer.
 */
export class BrowserEvidenceFiles implements BrowserEvidenceStoreFilePort {
  constructor(private readonly root: string) {
    if (!isAbsolute(root)) throw new Error('Browser evidence root must be absolute');
  }

  async writeFile(relativePath: string, data: Uint8Array | string): Promise<void> {
    const target = this.inside(relativePath);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, data, { mode: 0o600 });
  }

  async readFile(relativePath: string, maxBytes: number): Promise<Uint8Array | undefined> {
    const target = this.inside(relativePath);
    try {
      const details = await stat(target);
      if (!details.isFile() || details.size > maxBytes) return undefined;
      return await readFile(target);
    } catch {
      return undefined;
    }
  }

  /** Real folders only: a link is never listed, so cleanup never follows one. */
  async listDirectories(relativePath: string): Promise<readonly string[]> {
    const target = relativePath.length === 0 ? this.root : this.inside(relativePath);
    try {
      const entries = await readdir(target, { withFileTypes: true });
      return entries.filter((entry) => entry.isDirectory()).map(({ name }) => name);
    } catch {
      return [];
    }
  }

  async directoryModifiedAt(relativePath: string): Promise<number | undefined> {
    const target = this.inside(relativePath);
    try {
      return (await stat(target)).mtimeMs;
    } catch {
      return undefined;
    }
  }

  async removeDirectory(relativePath: string): Promise<void> {
    await rm(this.inside(relativePath), { recursive: true, force: true });
  }

  /** The absolute path, which must be below the root and never the root itself. */
  private inside(relativePath: string): string {
    const target = resolve(this.root, relativePath);
    const boundary = relative(this.root, target);
    if (boundary.length === 0 || boundary.startsWith('..') || isAbsolute(boundary)) {
      throw new Error('Browser evidence path left its folder');
    }
    return target;
  }
}
