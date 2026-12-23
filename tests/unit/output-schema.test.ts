import { describe, expect, it, vi } from 'vitest';

import { compileOutputSchema, outputSchemaProblems } from '../../src/headless/output-schema';
import {
  jsonAnswer,
  promptWithOutputSchema,
  withStructuredOutput,
} from '../../src/headless/structured-output';

import type { OutputSchema } from '../../src/headless/output-schema.types';
import type { AgentResult } from '../../src/sdk/create-agent.types';

function schemaOf(value: unknown): OutputSchema {
  const compiled = compileOutputSchema(value);
  if (typeof compiled === 'string') throw new Error(compiled);
  return compiled;
}

const REVIEW = schemaOf({
  type: 'object',
  required: ['verdict', 'issues'],
  additionalProperties: false,
  properties: {
    verdict: { enum: ['pass', 'fail'] },
    issues: { type: 'array', maxItems: 2, items: { type: 'string', minLength: 1 } },
    score: { type: 'integer', minimum: 0, maximum: 10 },
  },
});

describe('compileOutputSchema', () => {
  it('accepts a schema made of keywords it can check', () => {
    expect(typeof compileOutputSchema({ type: 'string' })).toBe('object');
  });

  it('refuses what is not an object', () => {
    expect(compileOutputSchema([])).toContain('JSON object');
    expect(compileOutputSchema('x')).toContain('JSON object');
  });

  it('refuses a keyword it would skip, so a rule is never silently dropped', () => {
    expect(compileOutputSchema({ type: 'string', pattern: '^a+$' })).toContain('pattern');
    expect(compileOutputSchema({ type: 'string', format: 'email' })).toContain('format');
  });

  it('refuses a type JSON does not have and a reference to outside the file', () => {
    expect(compileOutputSchema({ type: 'int' })).toContain('type');
    expect(compileOutputSchema({ $ref: 'https://example.test/schema.json' })).toContain('$ref');
  });

  it('refuses a schema nested without end', () => {
    expect(
      typeof compileOutputSchema({ $defs: { a: { $ref: '#/$defs/a' } }, $ref: '#/$defs/a' }),
    ).toBe('object');
    let deep: Record<string, unknown> = { type: 'string' };
    for (let level = 0; level < 60; level += 1) deep = { items: deep };
    expect(compileOutputSchema(deep)).toContain('nested too deeply');
  });
});

describe('outputSchemaProblems', () => {
  it('passes an answer that matches', () => {
    expect(outputSchemaProblems(REVIEW, { verdict: 'pass', issues: ['a'], score: 7 })).toEqual([]);
  });

  it('names the place and the rule of each mismatch, never the value', () => {
    const problems = outputSchemaProblems(REVIEW, {
      verdict: 'maybe-secret-value',
      issues: ['a', 'b', 'c'],
      extra: 1,
    });
    expect(problems.join('\n')).toContain('$.verdict: not one of the allowed values');
    expect(problems.join('\n')).toContain('$.issues: above maxItems 2');
    expect(problems.join('\n')).toContain('$.extra: not allowed');
    expect(problems.join('\n')).not.toContain('maybe-secret-value');
  });

  it('reports a missing property and a wrong type', () => {
    expect(outputSchemaProblems(REVIEW, { verdict: 'pass' })).toContain('$.issues: required');
    expect(outputSchemaProblems(REVIEW, 'text')[0]).toContain('must be object');
    expect(outputSchemaProblems(REVIEW, { verdict: 'pass', issues: [], score: 1.5 })[0]).toContain(
      'integer',
    );
  });

  it('checks anyOf, oneOf, const and a reference', () => {
    const schema = schemaOf({
      $defs: { name: { type: 'string', minLength: 2 } },
      anyOf: [{ $ref: '#/$defs/name' }, { type: 'null' }],
    });
    expect(outputSchemaProblems(schema, 'ab')).toEqual([]);
    expect(outputSchemaProblems(schema, null)).toEqual([]);
    expect(outputSchemaProblems(schema, 'a')).toHaveLength(1);
    expect(outputSchemaProblems(schemaOf({ const: 3 }), 4)).toHaveLength(1);
    expect(
      outputSchemaProblems(schemaOf({ oneOf: [{ type: 'number' }, { minimum: 0 }] }), 1),
    ).toHaveLength(1);
  });

  it('reports only the first few problems', () => {
    const schema = schemaOf({ type: 'array', items: { type: 'string' } });
    expect(outputSchemaProblems(schema, [1, 2, 3, 4, 5, 6, 7, 8]).length).toBeLessThanOrEqual(5);
  });

  it('ends a reference that points at itself', () => {
    const schema = schemaOf({ $defs: { a: { $ref: '#/$defs/a' } }, $ref: '#/$defs/a' });
    expect(outputSchemaProblems(schema, 1)[0]).toContain('nested too deeply');
  });
});

describe('jsonAnswer', () => {
  it('reads plain JSON, a fenced block after remarks, and JSON after prose', () => {
    expect(jsonAnswer('{"a":1}')).toEqual({ value: { a: 1 } });
    expect(jsonAnswer('Done.\n```json\n{"a":2}\n```')).toEqual({ value: { a: 2 } });
    expect(jsonAnswer('The result is {"a":3}')).toEqual({ value: { a: 3 } });
  });

  it('finds nothing in text without JSON', () => {
    expect(jsonAnswer('no json here')).toBeUndefined();
  });

  it('gives up on text with very many opening braces', () => {
    expect(jsonAnswer('{'.repeat(5_000))).toBeUndefined();
  });
});

describe('promptWithOutputSchema', () => {
  it('puts the task first and the shape last', () => {
    const prompt = promptWithOutputSchema('Review it.', REVIEW);
    expect(prompt.startsWith('Review it.')).toBe(true);
    expect(prompt.trimEnd().endsWith(JSON.stringify(REVIEW.root))).toBe(true);
  });
});

const completed = (text: string, toolCalls = 1): AgentResult => ({
  outcome: 'completed',
  exitCode: 0,
  toolCalls,
  deniedCalls: 0,
  text,
});

describe('withStructuredOutput', () => {
  it('returns the checked value without asking again', async () => {
    const ask = vi.fn();
    const result = await withStructuredOutput(
      completed('```json\n{"verdict":"pass","issues":[]}\n```'),
      REVIEW,
      ask,
    );
    expect(result.structuredOutput).toEqual({ verdict: 'pass', issues: [] });
    expect(ask).not.toHaveBeenCalled();
  });

  it('asks again on the same thread and counts both runs', async () => {
    const ask = vi.fn(() => Promise.resolve(completed('{"verdict":"fail","issues":["x"]}', 2)));
    const result = await withStructuredOutput(completed('not json', 3), REVIEW, ask);
    expect(result.structuredOutput).toEqual({ verdict: 'fail', issues: ['x'] });
    expect(result.toolCalls).toBe(5);
    expect(ask).toHaveBeenCalledTimes(1);
    const [question] = ask.mock.calls[0] as unknown as [string];
    expect(question).toContain('did not match');
    expect(question).toContain('no JSON');
  });

  it('fails with OUTPUT_SCHEMA_MISMATCH after the corrections are used up', async () => {
    const ask = vi.fn(() => Promise.resolve(completed('{"verdict":"nope","issues":[]}')));
    const result = await withStructuredOutput(completed('{}'), REVIEW, ask);
    expect(result.outcome).toBe('failed');
    expect(result.exitCode).toBe(1);
    expect(result.errorCode).toBe('OUTPUT_SCHEMA_MISMATCH');
    expect(result.structuredOutput).toBeUndefined();
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it('fails at once when the limits leave no room to ask', async () => {
    const result = await withStructuredOutput(completed('{}'), REVIEW, () =>
      Promise.resolve(undefined),
    );
    expect(result.errorCode).toBe('OUTPUT_SCHEMA_MISMATCH');
  });

  it('leaves a run that did not complete alone', async () => {
    const ask = vi.fn();
    const cancelled: AgentResult = { ...completed('partial'), outcome: 'cancelled', exitCode: 130 };
    const result = await withStructuredOutput(cancelled, REVIEW, ask);
    expect(result.exitCode).toBe(130);
    expect(ask).not.toHaveBeenCalled();
  });
});
