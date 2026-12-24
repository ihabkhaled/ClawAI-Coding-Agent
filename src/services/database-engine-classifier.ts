import { z } from 'zod';

import { classifyDatabaseStatement } from '../core/database-statement-policy';

import type { DatabaseProfileMetadata } from './database-profile-vault';

/** Classifies a statement by the rules of the engine it is written for. */
export function classifyForEngine(
  engine: DatabaseProfileMetadata['engine'],
  statement: string,
): ReturnType<typeof classifyDatabaseStatement> {
  if (engine === 'redis') return classifyRedis(statement);
  if (engine === 'mongodb') return classifyMongo(statement);
  if (engine === 'neo4j') return classifyNeo4j(statement);
  if (engine === 'elasticsearch' || engine === 'opensearch')
    return classifySearchDocument(statement);
  return classifyDatabaseStatement(statement);
}

function classifyRedis(statement: string): ReturnType<typeof classifyDatabaseStatement> {
  // The text goes to `redis-cli` on standard input, one command per line: a second line is a second command.
  if (/[\r\n]/u.test(statement.trim()))
    return { classification: 'ambiguous', normalizedVerb: '', statementCount: 2 };
  const verb = statement.trim().split(/\s/u)[0]?.toUpperCase() ?? '';
  const reads = new Set([
    'GET',
    'MGET',
    'HGET',
    'HGETALL',
    'LRANGE',
    'SMEMBERS',
    'ZRANGE',
    'SCAN',
    'TYPE',
    'TTL',
    'EXISTS',
    'INFO',
  ]);
  const writes = new Set([
    'SET',
    'MSET',
    'DEL',
    'HSET',
    'LPUSH',
    'RPUSH',
    'SADD',
    'ZADD',
    'EXPIRE',
  ]);
  return {
    classification: reads.has(verb) ? 'read' : writes.has(verb) ? 'write' : 'admin',
    normalizedVerb: verb,
    statementCount: 1,
  };
}

/** Operators that run JavaScript on the server: nothing says what they do. */
const MONGO_SCRIPT_OPERATORS = new Set(['$where', '$function', '$accumulator']);
/** Pipeline stages that write, whatever verb carries them. */
const MONGO_WRITE_STAGES = new Set(['$out', '$merge']);

/** Every key at any depth, so a stage hidden inside `$facet` or `$lookup` is found. */
function mongoKeys(value: unknown, depth = 0): string[] {
  if (depth > 64 || typeof value !== 'object' || value === null) return [];
  const children = Array.isArray(value) ? value : Object.values(value);
  const own = Array.isArray(value) ? [] : Object.keys(value);
  return [...own, ...children.flatMap((child) => mongoKeys(child, depth + 1))];
}

function classifyMongo(statement: string): ReturnType<typeof classifyDatabaseStatement> {
  try {
    const candidate: unknown = JSON.parse(statement);
    const command = z.record(z.string(), z.unknown()).parse(candidate);
    const verb = Object.keys(command)[0]?.toLowerCase() ?? '';
    const keys = mongoKeys(command).map((key) => key.toLowerCase());
    if (keys.some((key) => MONGO_SCRIPT_OPERATORS.has(key)))
      return { classification: 'ambiguous', normalizedVerb: verb.toUpperCase(), statementCount: 1 };
    if (keys.some((key) => MONGO_WRITE_STAGES.has(key)))
      return { classification: 'write', normalizedVerb: verb.toUpperCase(), statementCount: 1 };
    const reads = new Set([
      'find',
      'aggregate',
      'count',
      'distinct',
      'listcollections',
      'listindexes',
      'collstats',
      'dbstats',
      'explain',
    ]);
    const writes = new Set([
      'insert',
      'update',
      'delete',
      'findandmodify',
      'create',
      'createindexes',
      'dropindexes',
    ]);
    return {
      classification: reads.has(verb) ? 'read' : writes.has(verb) ? 'write' : 'admin',
      normalizedVerb: verb.toUpperCase(),
      statementCount: 1,
    };
  } catch {
    return { classification: 'ambiguous', normalizedVerb: '', statementCount: 0 };
  }
}

const NEO4J_WRITE_WORDS = ['CREATE', 'MERGE', 'SET', 'REMOVE', 'DELETE', 'DETACH', 'FOREACH'];
const NEO4J_UNSAFE_WORDS = ['CALL', 'LOAD', 'PERIODIC'];

function classifyNeo4j(statement: string): ReturnType<typeof classifyDatabaseStatement> {
  const masked = statement.replace(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`[^`]*`/gu, ' ');
  const words = masked.toUpperCase().match(/[A-Z_]+/gu) ?? [];
  const verb = words[0] ?? '';
  // `:source` and the like are shell commands of cypher-shell, and a second statement is not judged by its first word.
  if (/(?:^|\n)\s*:/u.test(masked) || words.some((word) => NEO4J_UNSAFE_WORDS.includes(word)))
    return { classification: 'ambiguous', normalizedVerb: verb, statementCount: 1 };
  const writeWord = words.find((word) => NEO4J_WRITE_WORDS.includes(word));
  if (writeWord !== undefined)
    return { classification: 'write', normalizedVerb: writeWord, statementCount: 1 };
  if (['MATCH', 'OPTIONAL', 'RETURN', 'EXPLAIN', 'PROFILE', 'WITH', 'UNWIND'].includes(verb))
    return { classification: 'read', normalizedVerb: verb, statementCount: 1 };
  return { classification: 'ambiguous', normalizedVerb: verb, statementCount: 1 };
}

function classifySearchDocument(statement: string): ReturnType<typeof classifyDatabaseStatement> {
  try {
    z.record(z.string(), z.unknown()).parse(JSON.parse(statement));
    return { classification: 'read', normalizedVerb: 'SEARCH', statementCount: 1 };
  } catch {
    return { classification: 'ambiguous', normalizedVerb: '', statementCount: 0 };
  }
}
