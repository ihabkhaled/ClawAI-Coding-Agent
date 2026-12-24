import { describe, expect, it } from 'vitest';

import {
  FileLeaseService,
  leaseOperations,
  leaseRefusalMessage,
  MAX_FILE_LEASES,
} from '../../src/core/file-lease';

import type { FileTransactionOperation } from '../../src/core/file-transaction';

const hash = `sha256:${'a'.repeat(64)}`;
const update = (path: string): FileTransactionOperation => ({
  kind: 'update',
  path,
  rootKey: 'r',
  content: 'x',
  beforeHash: hash,
});

describe('FileLeaseService', () => {
  it('grants, refuses another run, and is re-entrant', () => {
    const service = new FileLeaseService();
    expect(service.acquire('A', 'a.ts')).toBe('granted');
    expect(service.acquire('A', 'a.ts')).toBe('granted');
    expect(service.acquire('B', 'a.ts')).toEqual({ held: true, owner: 'A' });
    expect(service.ownerOf('a.ts')).toBe('A');
  });

  it('frees every path of a run for another run', () => {
    const service = new FileLeaseService();
    service.acquire('A', 'a.ts');
    service.acquire('A', 'b.ts');
    expect(service.leasesOf('A')).toEqual(['a.ts', 'b.ts']);
    service.release('A');
    expect(service.acquire('B', 'a.ts')).toBe('granted');
    service.releasePath('B', 'a.ts');
    expect(service.ownerOf('a.ts')).toBeUndefined();
  });

  it('treats ./a.ts, a.ts and backslash paths as one file', () => {
    const service = new FileLeaseService();
    service.acquire('A', './src\\a.ts');
    expect(service.acquire('B', 'src/a.ts')).toEqual({ held: true, owner: 'A' });
  });

  it('refuses past the size bound with a clear error', () => {
    const service = new FileLeaseService();
    for (let index = 0; index < MAX_FILE_LEASES; index += 1)
      service.acquire('A', `f${String(index)}`);
    expect(() => service.acquire('A', 'one-more')).toThrow(/Too many files/u);
    expect(service.acquire('A', 'f0')).toBe('granted');
  });

  it('lets exactly one of two racing runs have the file', async () => {
    const service = new FileLeaseService();
    const results = await Promise.all(
      ['A', 'B'].map((run) => Promise.resolve().then(() => service.acquire(run, 'a.ts'))),
    );
    expect(results.filter((result) => result === 'granted')).toHaveLength(1);
  });

  it('says it in plain English', () => {
    expect(leaseRefusalMessage('a.ts', 'A')).toBe(
      'a.ts is being edited by another conversation. Wait for it to finish, then try again.',
    );
  });
});

describe('leaseOperations', () => {
  it('is all or nothing across a multi-file transaction', () => {
    const service = new FileLeaseService();
    service.acquire('A', 'r/b.ts');
    const refusal = leaseOperations(service, 'B', [update('a.ts'), update('b.ts')]);
    expect(refusal).toBe(leaseRefusalMessage('b.ts', 'A'));
    expect(service.ownerOf('r/a.ts')).toBeUndefined();
    expect(service.leasesOf('B')).toEqual([]);
  });

  it('keeps leases it took, and keeps earlier ones when refused', () => {
    const service = new FileLeaseService();
    service.acquire('B', 'r/a.ts');
    service.acquire('A', 'r/c.ts');
    expect(leaseOperations(service, 'B', [update('a.ts'), update('c.ts')])).toBeDefined();
    expect(service.ownerOf('r/a.ts')).toBe('B');
    expect(leaseOperations(service, 'B', [update('a.ts'), update('d.ts')])).toBeUndefined();
    expect(service.leasesOf('B').sort()).toEqual(['r/a.ts', 'r/d.ts']);
  });

  it('counts both ends of a rename', () => {
    const service = new FileLeaseService();
    service.acquire('A', 'r/new.ts');
    const rename: FileTransactionOperation = {
      kind: 'rename',
      path: 'old.ts',
      destination: 'new.ts',
      rootKey: 'r',
      beforeHash: hash,
    };
    expect(leaseOperations(service, 'B', [rename])).toBeDefined();
    expect(service.ownerOf('r/old.ts')).toBeUndefined();
  });
});
