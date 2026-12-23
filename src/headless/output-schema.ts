import {
  OUTPUT_SCHEMA_MAX_DEPTH,
  OUTPUT_SCHEMA_MAX_PROBLEMS,
  OUTPUT_SCHEMA_NOTES,
  OUTPUT_SCHEMA_RULES,
  OUTPUT_SCHEMA_TYPES,
} from './output-schema.constants';

import type { JsonRecord, OutputSchema } from './output-schema.types';

const NUMBER_RULES = [
  'minItems',
  'maxItems',
  'minLength',
  'maxLength',
  'minimum',
  'maximum',
  'exclusiveMinimum',
  'exclusiveMaximum',
];

const LIST_RULES = ['enum', 'anyOf', 'oneOf', 'allOf'];
const MAP_RULES = ['properties', '$defs', 'definitions'];

const isRecord = (value: unknown): value is JsonRecord =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const listOf = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : []);

/** The schema a local `$ref` names, or undefined. Own names only, so `__proto__` finds nothing. */
function resolveReference(root: JsonRecord, reference: unknown): unknown {
  if (reference === '#') return root;
  if (typeof reference !== 'string' || !reference.startsWith('#/')) return undefined;
  let node: unknown = root;
  for (const part of reference.slice(2).split('/')) {
    const name = part.replaceAll('~1', '/').replaceAll('~0', '~');
    if (!isRecord(node) || !Object.hasOwn(node, name)) return undefined;
    node = node[name];
  }
  return node;
}

/** The schemas directly inside one schema, each with where it stands. */
function innerSchemas(node: JsonRecord, at: string): readonly (readonly [string, unknown])[] {
  const maps = MAP_RULES.flatMap((keyword) =>
    isRecord(node[keyword])
      ? Object.entries(node[keyword]).map(
          ([name, schema]) => [`${at}/${keyword}/${name}`, schema] as const,
        )
      : [],
  );
  const lists = ['anyOf', 'oneOf', 'allOf'].flatMap((keyword) =>
    listOf(node[keyword]).map(
      (schema, index) => [`${at}/${keyword}/${String(index)}`, schema] as const,
    ),
  );
  const single = ['items', 'additionalProperties'].flatMap((keyword) =>
    Object.hasOwn(node, keyword) ? [[`${at}/${keyword}`, node[keyword]] as const] : [],
  );
  return [...maps, ...lists, ...single];
}

function typeProblem(value: unknown): string | undefined {
  const types: readonly unknown[] = Array.isArray(value) ? value : [value];
  const known = types.every((type) => OUTPUT_SCHEMA_TYPES.some((name) => name === type));
  return known && types.length > 0 ? undefined : 'names a type JSON does not have';
}

/** What is wrong with the shape of one keyword's value, or undefined. */
function keywordProblem(root: JsonRecord, keyword: string, value: unknown): string | undefined {
  if (keyword === 'type') return typeProblem(value);
  if (keyword === '$ref' && resolveReference(root, value) === undefined) {
    return 'must point inside this file, such as #/$defs/name';
  }
  if (NUMBER_RULES.includes(keyword) && typeof value !== 'number') return 'must be a number';
  if (LIST_RULES.includes(keyword) && listOf(value).length === 0) {
    return 'must be a list with entries';
  }
  if (keyword === 'required' && !Array.isArray(value)) return 'must be a list';
  return MAP_RULES.includes(keyword) && !isRecord(value) ? 'must be an object' : undefined;
}

function schemaProblem(
  root: JsonRecord,
  node: unknown,
  at: string,
  depth: number,
): string | undefined {
  if (typeof node === 'boolean') return undefined;
  if (!isRecord(node)) return `${at} is not a schema.`;
  if (depth > OUTPUT_SCHEMA_MAX_DEPTH) return `${at} is nested too deeply.`;
  for (const [keyword, value] of Object.entries(node)) {
    if (OUTPUT_SCHEMA_RULES.includes(keyword) || OUTPUT_SCHEMA_NOTES.includes(keyword)) {
      const problem = keywordProblem(root, keyword, value);
      if (problem !== undefined) return `${at}/${keyword} ${problem}.`;
    } else return `${at}/${keyword} is not a keyword this runner can check.`;
  }
  for (const [place, inner] of innerSchemas(node, at)) {
    const problem = schemaProblem(root, inner, place, depth + 1);
    if (problem !== undefined) return problem;
  }
  return undefined;
}

/** A schema ready to check answers with, or the message naming what it cannot check. */
export function compileOutputSchema(value: unknown): OutputSchema | string {
  if (!isRecord(value)) return 'The output schema must be a JSON object.';
  const problem = schemaProblem(value, value, '#', 0);
  return problem === undefined ? { root: value } : `The output schema: ${problem}`;
}

function typeName(value: unknown): string {
  if (value === null) return 'null';
  return Array.isArray(value) ? 'array' : typeof value;
}

function hasType(type: unknown, value: unknown): boolean {
  if (type === 'integer') return Number.isInteger(value);
  return typeName(value) === type;
}

function sameJson(left: unknown, right: unknown): boolean {
  if (Array.isArray(left) && Array.isArray(right)) {
    return left.length === right.length && left.every((entry, i) => sameJson(entry, right[i]));
  }
  if (isRecord(left) && isRecord(right)) {
    const names = Object.keys(left);
    return (
      names.length === Object.keys(right).length &&
      names.every((name) => Object.hasOwn(right, name) && sameJson(left[name], right[name]))
    );
  }
  return left === right;
}

interface Check {
  readonly root: JsonRecord;
  readonly node: JsonRecord;
  readonly at: string;
  readonly depth: number;
}

function limit(node: JsonRecord, keyword: string): number | undefined {
  const value = node[keyword];
  return typeof value === 'number' ? value : undefined;
}

function sizeProblems(
  { node, at }: Check,
  size: number,
  least: string,
  most: string,
): readonly string[] {
  const min = limit(node, least);
  const max = limit(node, most);
  return [
    ...(min !== undefined && size < min ? [`${at}: below ${least} ${String(min)}`] : []),
    ...(max !== undefined && size > max ? [`${at}: above ${most} ${String(max)}`] : []),
  ];
}

function numberProblems(check: Check, value: number): readonly string[] {
  const above = limit(check.node, 'exclusiveMinimum');
  const below = limit(check.node, 'exclusiveMaximum');
  return [
    ...sizeProblems(check, value, 'minimum', 'maximum'),
    ...(above !== undefined && value <= above
      ? [`${check.at}: must be above ${String(above)}`]
      : []),
    ...(below !== undefined && value >= below
      ? [`${check.at}: must be below ${String(below)}`]
      : []),
  ];
}

function objectProblems(check: Check, value: JsonRecord): readonly string[] {
  const { node, at } = check;
  const properties = isRecord(node.properties) ? node.properties : {};
  const missing = listOf(node.required).flatMap((name) =>
    typeof name === 'string' && !Object.hasOwn(value, name) ? [`${at}.${name}: required`] : [],
  );
  const members = Object.entries(value).flatMap(([name, member]) => {
    const place = `${at}.${name}`;
    const known = Object.hasOwn(properties, name);
    if (!known && node.additionalProperties === false) return [`${place}: not allowed`];
    const schema = known ? properties[name] : node.additionalProperties;
    return problemsAt({ ...check, at: place }, schema, member);
  });
  return [...missing, ...members];
}

function valueProblems(check: Check, value: unknown): readonly string[] {
  if (typeof value === 'number') return numberProblems(check, value);
  // Characters, as JSON Schema counts them, not UTF-16 units.
  if (typeof value === 'string') {
    return sizeProblems(check, Array.from(value).length, 'minLength', 'maxLength');
  }
  if (Array.isArray(value)) {
    return [
      ...sizeProblems(check, value.length, 'minItems', 'maxItems'),
      ...value.flatMap((entry, index) =>
        problemsAt({ ...check, at: `${check.at}[${String(index)}]` }, check.node.items, entry),
      ),
    ];
  }
  return isRecord(value) ? objectProblems(check, value) : [];
}

function combinedProblems(check: Check, value: unknown): readonly string[] {
  const { node, at } = check;
  const matches = (keyword: string): number =>
    listOf(node[keyword]).filter((schema) => problemsAt(check, schema, value).length === 0).length;
  return [
    ...listOf(node.allOf).flatMap((schema) => problemsAt(check, schema, value)),
    ...(node.anyOf !== undefined && matches('anyOf') === 0 ? [`${at}: matches none of anyOf`] : []),
    ...(node.oneOf !== undefined && matches('oneOf') !== 1
      ? [`${at}: must match exactly one of oneOf`]
      : []),
  ];
}

/** `enum` and `const`: the answer must equal a value the schema spells out. */
function fixedProblems({ node, at }: Check, value: unknown): readonly string[] {
  const inEnum =
    node.enum === undefined || listOf(node.enum).some((entry) => sameJson(entry, value));
  const isConst = !Object.hasOwn(node, 'const') || sameJson(node.const, value);
  return [
    ...(inEnum ? [] : [`${at}: not one of the allowed values`]),
    ...(isConst ? [] : [`${at}: not the required value`]),
  ];
}

function problemsAt(parent: Check, schema: unknown, value: unknown): readonly string[] {
  const { root, at } = parent;
  if (schema === false) return [`${at}: not allowed`];
  if (!isRecord(schema)) return [];
  const depth = parent.depth + 1;
  // A `$ref` to itself never gets deeper into the answer, so depth is what ends it.
  if (depth > OUTPUT_SCHEMA_MAX_DEPTH) return [`${at}: nested too deeply to check`];
  const check: Check = { root, node: schema, at, depth };
  const types: readonly unknown[] = Array.isArray(schema.type) ? schema.type : [schema.type];
  if (schema.type !== undefined && !types.some((type) => hasType(type, value))) {
    return [`${at}: must be ${types.map(String).join(' or ')}, not ${typeName(value)}`];
  }
  return [
    ...(schema.$ref === undefined
      ? []
      : problemsAt(check, resolveReference(root, schema.$ref), value)),
    ...fixedProblems(check, value),
    ...valueProblems(check, value),
    ...combinedProblems(check, value),
  ];
}

/**
 * Why an answer does not match, the first few reasons; empty when it does. A
 * reason names the place and the rule, never the value, which could be a secret.
 */
export function outputSchemaProblems(schema: OutputSchema, value: unknown): readonly string[] {
  const { root } = schema;
  return problemsAt({ root, node: root, at: '$', depth: 0 }, root, value).slice(
    0,
    OUTPUT_SCHEMA_MAX_PROBLEMS,
  );
}
