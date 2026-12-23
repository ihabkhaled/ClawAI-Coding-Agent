import type { BrowserEvidenceStoreFilePort } from '../../src/services/browser-evidence-store.types';

/** The shortest thing that starts like a real PNG. */
export const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]);

export function memoryFiles(): BrowserEvidenceStoreFilePort & {
  readonly files: Map<string, Uint8Array>;
} {
  const files = new Map<string, Uint8Array>();
  return {
    files,
    writeFile: async (path, data) => {
      files.set(path, typeof data === 'string' ? new TextEncoder().encode(data) : data);
    },
    readFile: async (path) => files.get(path),
    listDirectories: async () => [
      ...new Set([...files.keys()].map((path) => path.split('/')[0] ?? '')),
    ],
    directoryModifiedAt: async () => 0,
    removeDirectory: async (name) => {
      for (const path of [...files.keys()]) if (path.startsWith(`${name}/`)) files.delete(path);
    },
  };
}
