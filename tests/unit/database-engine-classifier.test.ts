import { describe, expect, it } from 'vitest';

import { classifyForEngine } from '../../src/services/database-engine-classifier';

describe('redis statements', () => {
  it.each(['GET k', 'mget a b', 'HGETALL h', 'SCAN 0', 'TTL k', 'INFO'])('%s is a read', (text) => {
    expect(classifyForEngine('redis', text).classification).toBe('read');
  });

  it.each(['SET k v', 'DEL k', 'HSET h f v', 'EXPIRE k 10'])('%s is a write', (text) => {
    expect(classifyForEngine('redis', text).classification).toBe('write');
  });

  it.each([
    'EVAL "return 1" 0',
    'FLUSHALL',
    'FLUSHDB',
    'CONFIG SET dir /tmp',
    'DEBUG SLEEP 1',
    'SCRIPT LOAD x',
    'MODULE LOAD /x.so',
    'SHUTDOWN',
    'SLAVEOF host 1',
    'REPLICAOF host 1',
    'ACL SETUSER x',
    'KEYS *',
  ])('%s is admin, never run', (text) => {
    expect(classifyForEngine('redis', text).classification).toBe('admin');
  });

  it('a second line is a second command and is refused', () => {
    expect(classifyForEngine('redis', 'GET a\nFLUSHALL').classification).toBe('ambiguous');
  });
});

describe('mongodb commands', () => {
  const classify = (command: unknown): string =>
    classifyForEngine('mongodb', JSON.stringify(command)).classification;

  it('a plain find and aggregate are reads', () => {
    expect(classify({ find: 'users', filter: { a: 1 } })).toBe('read');
    expect(classify({ aggregate: 'users', pipeline: [{ $match: { a: 1 } }] })).toBe('read');
  });

  it('an aggregate with $out or $merge is a write, at any depth', () => {
    expect(classify({ aggregate: 'u', pipeline: [{ $match: {} }, { $out: 'copy' }] })).toBe(
      'write',
    );
    expect(classify({ aggregate: 'u', pipeline: [{ $merge: { into: 'x' } }] })).toBe('write');
    expect(classify({ aggregate: 'u', pipeline: [{ $facet: { a: [{ $out: 'copy' }] } }] })).toBe(
      'write',
    );
    expect(
      classify({ aggregate: 'u', pipeline: [{ $lookup: { pipeline: [{ $MERGE: {} }] } }] }),
    ).toBe('write');
  });

  it('server-side JavaScript is ambiguous and never runs', () => {
    expect(classify({ find: 'u', filter: { $where: 'sleep(1)' } })).toBe('ambiguous');
    expect(
      classify({ aggregate: 'u', pipeline: [{ $addFields: { x: { $function: { body: 'x' } } } }] }),
    ).toBe('ambiguous');
    expect(
      classify({ aggregate: 'u', pipeline: [{ $group: { _id: 1, v: { $accumulator: {} } } }] }),
    ).toBe('ambiguous');
  });

  it('script operators win over write stages', () => {
    expect(
      classify({ aggregate: 'u', pipeline: [{ $out: 'x' }, { $match: { $where: '1' } }] }),
    ).toBe('ambiguous');
  });

  it('writes, admin verbs and broken JSON keep their classes', () => {
    expect(classify({ insert: 'u', documents: [] })).toBe('write');
    expect(classify({ dropDatabase: 1 })).toBe('admin');
    expect(classifyForEngine('mongodb', '{not json').classification).toBe('ambiguous');
  });
});

describe('neo4j and search documents', () => {
  it('reads and writes are told apart and CALL is refused', () => {
    expect(classifyForEngine('neo4j', 'MATCH (n) RETURN n').classification).toBe('read');
    expect(classifyForEngine('neo4j', 'MATCH (n) DETACH DELETE n').classification).toBe('write');
    expect(classifyForEngine('neo4j', 'CALL dbms.x()').classification).toBe('ambiguous');
  });

  it('a search body is a read; anything else is refused', () => {
    expect(classifyForEngine('elasticsearch', '{"query":{"match_all":{}}}').classification).toBe(
      'read',
    );
    expect(classifyForEngine('opensearch', 'not json').classification).toBe('ambiguous');
  });
});
