type Json = Record<string, unknown>;

/** Keywords that only document; they accept everything. */
const NOTES = new Set(['$schema', '$id', 'title', 'description', 'definitions', 'default']);

function resolve(root: Json, ref: string): Json {
  return ref
    .replace('#/', '')
    .split('/')
    .reduce<unknown>((node, key) => (node as Json)[key], root) as Json;
}

function isRecord(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function typeMatches(type: unknown, value: unknown): boolean {
  if (type === 'array') return Array.isArray(value);
  if (type === 'object') return isRecord(value);
  return typeof value === type;
}

type Rule = (rule: never, value: unknown, node: Json, root: Json) => boolean;

/** As JSON Schema says: a keyword for another type accepts the value; `type` refuses it. */
const RULES: Readonly<Record<string, Rule>> = {
  $ref: (ref: string, value, _node, root) => check(root, resolve(root, ref), value),
  type: (type: string, value) => typeMatches(type, value),
  enum: (allowed: unknown[], value) => allowed.includes(value),
  oneOf: (options: Json[], value, _node, root) =>
    options.filter((option) => check(root, option, value)).length === 1,
  pattern: (pattern: string, value) =>
    typeof value !== 'string' || new RegExp(pattern, 'u').test(value),
  format: (format: string, value) => {
    if (format !== 'uri') throw new Error(`Unsupported format: ${format}`);
    return typeof value !== 'string' || URL.canParse(value);
  },
  minLength: (limit: number, value) => typeof value !== 'string' || value.length >= limit,
  maxLength: (limit: number, value) => typeof value !== 'string' || value.length <= limit,
  maxItems: (limit: number, value) => !Array.isArray(value) || value.length <= limit,
  maxProperties: (limit: number, value) => !isRecord(value) || Object.keys(value).length <= limit,
  required: (keys: string[], value) =>
    !isRecord(value) || keys.every((key) => value[key] !== undefined),
  items: (item: Json, value, _node, root) =>
    !Array.isArray(value) || value.every((entry) => check(root, item, entry)),
  propertyNames: (names: Json, value, _node, root) =>
    !isRecord(value) || Object.keys(value).every((key) => check(root, names, key)),
  properties: (properties: Record<string, Json>, value, _node, root) =>
    !isRecord(value) ||
    Object.entries(properties).every(
      ([key, child]) => value[key] === undefined || check(root, child, value[key]),
    ),
  additionalProperties: (extra: Json | false, value, node, root) => {
    if (!isRecord(value)) return true;
    const known = isRecord(node.properties) ? node.properties : {};
    return Object.entries(value)
      .filter(([key]) => !Object.hasOwn(known, key))
      .every(([, entry]) => extra !== false && check(root, extra, entry));
  },
};

function check(root: Json, node: Json, value: unknown): boolean {
  return Object.entries(node)
    .filter(([keyword]) => !NOTES.has(keyword))
    .every(([keyword, rule]) => {
      const apply = RULES[keyword];
      if (apply === undefined) throw new Error(`Unsupported schema keyword: ${keyword}`);
      return apply(rule as never, value, node, root);
    });
}

/**
 * A validator for the keywords the plugin schemas use and no others: `ajv` is
 * only a transitive dependency here. An unknown keyword throws, so a later
 * schema edit cannot silently validate nothing.
 */
export function matchesSchema(root: Json, value: unknown): boolean {
  return check(root, root, value);
}
