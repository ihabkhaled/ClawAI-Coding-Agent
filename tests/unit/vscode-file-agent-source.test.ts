import { beforeEach, describe, expect, it, vi } from 'vitest';

const disk = vi.hoisted(() => ({
  entries: [] as [string, number][],
  contents: new Map<string, Uint8Array>(),
  directoryType: 2,
  statError: undefined as string | undefined,
  statSize: 10,
  listed: 0,
}));

vi.mock('vscode', () => {
  class FileSystemError extends Error {
    constructor(readonly code: string) {
      super(code);
    }
  }
  return {
    FileSystemError,
    FileType: { File: 1, Directory: 2, SymbolicLink: 64 },
    Uri: {
      joinPath: (base: { path: string }, ...parts: string[]) => ({
        path: [base.path, ...parts].join('/'),
      }),
    },
    workspace: {
      fs: {
        stat: async (uri: { path: string }) => {
          if (disk.statError !== undefined) throw new FileSystemError(disk.statError);
          return uri.path.endsWith('.md')
            ? { type: 1, size: disk.statSize }
            : { type: disk.directoryType, size: 0 };
        },
        readDirectory: async () => {
          disk.listed += 1;
          return disk.entries;
        },
        readFile: async (uri: { path: string }) => {
          const bytes = disk.contents.get(uri.path.split('/').at(-1) ?? '');
          if (bytes === undefined) throw new FileSystemError('NoPermissions');
          return bytes;
        },
      },
    },
  };
});

import { VscodeFileAgentSource } from '../../src/infrastructure/vscode-file-agent-source';
import { FileAgentCatalogService } from '../../src/services/file-agent-catalog-service';

const folder = { path: '/workspace' } as never;
const source = new VscodeFileAgentSource(() => folder);
const text = '---\nname: reviewer\ndescription: Reviews.\n---\nBe exact.';

describe('file agent loading', () => {
  beforeEach(() => {
    disk.entries = [['reviewer.md', 1]];
    disk.contents = new Map([['reviewer.md', new TextEncoder().encode(text)]]);
    disk.directoryType = 2;
    disk.statError = undefined;
    disk.statSize = 10;
    disk.listed = 0;
  });

  it('loads Markdown agents of a trusted workspace and ignores other files', async () => {
    disk.entries.push(['agents.json', 1]);

    const catalog = await new FileAgentCatalogService(source, () => true).load();

    expect(catalog.agents.map(({ name }) => name)).toEqual(['reviewer']);
    expect(catalog.problems).toEqual([]);
  });

  it('does not even list the folder of an untrusted workspace', async () => {
    const catalog = await new FileAgentCatalogService(source, () => false).load();

    expect(catalog.agents).toEqual([]);
    expect(disk.listed).toBe(0);
  });

  it('reports links, oversized, unreadable and non-UTF-8 files instead of dropping them', async () => {
    disk.entries = [
      ['a-link.md', 65],
      ['b-gone.md', 1],
      ['c-binary.md', 1],
      ['d-big.md', 1],
    ];
    disk.contents = new Map([
      ['c-binary.md', new Uint8Array([0xff, 0xfe, 0xfd])],
      ['d-big.md', new Uint8Array(33 * 1024)],
    ]);

    const catalog = await new FileAgentCatalogService(source, () => true).load();

    expect(catalog.problems.map(({ code }) => code)).toEqual([
      'not-a-file',
      'unreadable',
      'unreadable',
      'too-large',
    ]);
  });

  it('does not read a file whose size is already over the limit', async () => {
    disk.statSize = 40_000;

    await expect(source.list()).resolves.toEqual({
      unreadable: false,
      files: [{ fileName: 'reviewer.md', problem: 'too-large' }],
    });
  });

  it('is empty without a folder or without the agents directory', async () => {
    await expect(new VscodeFileAgentSource(() => undefined).list()).resolves.toEqual({
      unreadable: false,
      files: [],
    });
    disk.statError = 'FileNotFound';
    await expect(source.list()).resolves.toEqual({ unreadable: false, files: [] });
  });

  it.each([
    ['a linked directory', () => (disk.directoryType = 66)],
    ['a directory that cannot be read', () => (disk.statError = 'NoPermissions')],
    [
      'more files than the limit',
      () => (disk.entries = Array.from({ length: 101 }, (_, i) => [`a${String(i)}.md`, 1])),
    ],
  ])('refuses %s', async (_label, arrange) => {
    arrange();

    await expect(source.list()).resolves.toEqual({ unreadable: true, files: [] });
  });
});

describe('agent file extension', () => {
  it('lists a file whatever the case of its extension', async () => {
    disk.entries = [['reviewer.MD', 1]];
    disk.contents = new Map([['reviewer.MD', new TextEncoder().encode(text)]]);
    disk.directoryType = 2;
    disk.statError = undefined;

    const listing = await source.list();

    expect(listing.files.map((entry) => entry.fileName)).toEqual(['reviewer.MD']);
  });
});
