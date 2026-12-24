import {
  CONTRACT_JSON_TYPES,
  CONTRACT_MAX_DEPTH,
  CONTRACT_MAX_OPERATIONS,
  CONTRACT_MAX_PARAMETERS,
  CONTRACT_MAX_PROPERTIES,
  CONTRACT_MAX_RESPONSES,
  CONTRACT_MAX_TARGET_CHARS,
  CONTRACT_OPENAPI_METHODS,
  CONTRACT_SECRET_NAME,
} from './contract-tool.constants';
import { keepHeader, label, list, record, text } from './contract-values';

import type {
  ContractCollection,
  ContractOperation,
  ContractPropertyType,
} from './contract-tool.types';
import type { ContractVariables, JsonRecord, OpenApiContext } from './contract-values.types';

function pointed(root: JsonRecord, ref: string): unknown {
  let node: unknown = root;
  for (const part of ref.slice(2).split('/')) {
    const key = part.replaceAll('~1', '/').replaceAll('~0', '~');
    node = Object.hasOwn(record(node), key) ? record(node)[key] : undefined;
  }
  return node;
}

/**
 * Follows local `#/...` references only; a remote reference is never fetched.
 * Undefined when there is nothing to read: a remote reference, a loop, a missing
 * target or a value that is not an object.
 */
function followed(context: OpenApiContext, value: unknown): JsonRecord | undefined {
  let current = value;
  for (let depth = 0; depth < CONTRACT_MAX_DEPTH; depth += 1) {
    if (typeof current !== 'object' || current === null || Array.isArray(current)) return undefined;
    const ref = text(record(current).$ref);
    if (ref === undefined) return record(current);
    if (!ref.startsWith('#/')) return undefined;
    current = pointed(context.root, ref);
  }
  return undefined;
}

function resolved(context: OpenApiContext, value: unknown): JsonRecord {
  return followed(context, value) ?? {};
}

function sample(context: OpenApiContext, parameter: JsonRecord): string | undefined {
  const name = text(parameter.name) ?? '';
  if (Object.hasOwn(context.variables, name)) return context.variables[name];
  const schema = resolved(context, parameter.schema);
  const value: unknown =
    parameter.example ?? schema.example ?? schema.default ?? list(schema.enum)[0];
  return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
    ? String(value)
    : undefined;
}

/** A dot segment would change the path, and a huge value would stall expansion. */
function usable(value: string | undefined): value is string {
  if (value === undefined || value === '.' || value === '..') return false;
  return value.length <= CONTRACT_MAX_TARGET_CHARS;
}

/** Path parameters and required query parameters; a credential-named query is left out. */
function wanted(parameter: JsonRecord): boolean {
  if (parameter.in === 'path') return true;
  return (
    parameter.in === 'query' &&
    parameter.required === true &&
    !CONTRACT_SECRET_NAME.test(text(parameter.name) ?? '')
  );
}

function targetOf(
  context: OpenApiContext,
  path: string,
  parameters: readonly JsonRecord[],
): Pick<ContractOperation, 'target' | 'unresolved'> {
  const oversized = { target: '/', unresolved: 'The operation is too large to check.' };
  if (parameters.length > CONTRACT_MAX_PARAMETERS || path.length > CONTRACT_MAX_TARGET_CHARS) {
    return oversized;
  }
  let target = path;
  const query = new URLSearchParams();
  const missing: string[] = [];
  for (const parameter of parameters.filter(wanted)) {
    const name = text(parameter.name) ?? '';
    const value = sample(context, parameter);
    if (!usable(value)) missing.push(name);
    else if (parameter.in === 'query') query.set(name, value);
    else target = target.replaceAll(`{${name}}`, encodeURIComponent(value));
    if (target.length > CONTRACT_MAX_TARGET_CHARS * 4) return oversized;
  }
  const left = /\{[^{}]*\}/u.exec(target);
  if (left !== null && missing.length === 0) missing.push(left[0]);
  const search = query.toString();
  return {
    target: search === '' ? target : `${target}?${search}`,
    unresolved: missing.length === 0 ? undefined : `No value for ${label(missing.join(', '))}.`,
  };
}

/**
 * The JSON types a schema allows, or nothing when it does not say plainly: a
 * composed schema (`anyOf`, `oneOf`), a missing type or a name this checker
 * does not know is left unchecked rather than reported as a mismatch.
 */
function jsonTypes(schema: JsonRecord): readonly string[] {
  const named = typeof schema.type === 'string' ? [schema.type] : list(schema.type);
  const types = named.filter(
    (type): type is string => typeof type === 'string' && CONTRACT_JSON_TYPES.includes(type),
  );
  if (types.length === 0 || types.length !== named.length) return [];
  return schema.nullable === true ? [...new Set([...types, 'null'])] : [...new Set(types)];
}

function propertyTypes(
  context: OpenApiContext,
  schema: JsonRecord,
): readonly ContractPropertyType[] {
  return Object.entries(record(schema.properties))
    .slice(0, CONTRACT_MAX_PROPERTIES)
    .map(([name, property]) => ({ name, types: jsonTypes(resolved(context, property)) }))
    .filter(({ types }) => types.length > 0);
}

/** What the first documented 2xx response says about its JSON body. */
function documentedBody(
  context: OpenApiContext,
  responses: JsonRecord,
): Pick<ContractOperation, 'requiredKeys' | 'propertyTypes' | 'bodyStatus' | 'bodyList'> {
  const bodyStatus = Object.keys(responses).find((key) => /^2(?:\d\d|XX)$/iu.test(key));
  const content =
    bodyStatus === undefined ? {} : record(resolved(context, responses[bodyStatus]).content);
  const json = Object.keys(content).find((type) => type.includes('json'));
  const documented = json === undefined ? {} : resolved(context, record(content[json]).schema);
  // A list is checked through its items: that is where an API puts the fields people rely on.
  const bodyList = documented.type === 'array';
  const schema = bodyList ? resolved(context, documented.items) : documented;
  return {
    bodyList,
    requiredKeys: list(schema.required).filter((key): key is string => typeof key === 'string'),
    propertyTypes: propertyTypes(context, schema),
    bodyStatus,
  };
}

function responseTypes(context: OpenApiContext, responses: JsonRecord): readonly string[] {
  const types = Object.values(responses)
    .slice(0, CONTRACT_MAX_RESPONSES)
    .flatMap((response) =>
      Object.keys(record(resolved(context, response).content)).slice(0, CONTRACT_MAX_RESPONSES),
    );
  return [...new Set(types.map((type) => type.toLowerCase()))].filter(
    (type) => !type.includes('*'),
  );
}

function exampleBody(context: OpenApiContext, operation: JsonRecord): string | undefined {
  const content = record(resolved(context, operation.requestBody).content);
  const media = record(content['application/json']);
  const example = media.example ?? resolved(context, media.schema).example;
  return example === undefined ? undefined : JSON.stringify(example);
}

function parametersOf(
  context: OpenApiContext,
  item: JsonRecord,
  operation: JsonRecord,
): readonly JsonRecord[] {
  // One past the limit is kept, so the operation is reported and not trimmed.
  const bounded = (value: unknown): readonly unknown[] =>
    list(value).slice(0, CONTRACT_MAX_PARAMETERS + 1);
  const own = bounded(operation.parameters).map((entry) => resolved(context, entry));
  const shared = bounded(item.parameters)
    .map((entry) => resolved(context, entry))
    .filter((entry) => !own.some((other) => other.name === entry.name && other.in === entry.in));
  return [...shared, ...own];
}

function operationOf(
  context: OpenApiContext,
  path: string,
  method: string,
  item: JsonRecord,
): ContractOperation {
  const operation = record(item[method]);
  const responses = record(operation.responses);
  const body = exampleBody(context, operation);
  const headers: Record<string, string> = {};
  if (body !== undefined) keepHeader(headers, 'content-type', 'application/json');
  return {
    name: label(text(operation.operationId) ?? `${method.toUpperCase()} ${path}`),
    method: method.toUpperCase(),
    ...targetOf(context, path, parametersOf(context, item, operation)),
    headers,
    body,
    statuses: Object.keys(responses)
      .filter((key) => /^[1-5](?:\d\d|XX)$/iu.test(key))
      .slice(0, CONTRACT_MAX_RESPONSES),
    contentTypes: responseTypes(context, responses),
    ...documentedBody(context, responses),
  };
}

/** The operations of an OpenAPI 3 document. */
export function openApiCollection(
  root: JsonRecord,
  variables: ContractVariables,
): ContractCollection {
  const context: OpenApiContext = { root, variables };
  const operations: ContractOperation[] = [];
  const unread: string[] = [];
  let omitted = 0;
  for (const [path, raw] of Object.entries(record(root.paths))) {
    if (!path.startsWith('/')) continue;
    const target = followed(context, raw);
    if (target === undefined) {
      if (unread.length >= CONTRACT_MAX_OPERATIONS) omitted += 1;
      else unread.push(label(path));
    }
    // Operations written beside a `$ref` are the file's too, readable target or not.
    const item = { ...target, ...record(raw) };
    for (const method of CONTRACT_OPENAPI_METHODS.filter((name) => Object.hasOwn(item, name))) {
      if (operations.length >= CONTRACT_MAX_OPERATIONS) omitted += 1;
      else operations.push(operationOf(context, path, method, item));
    }
  }
  const server = text(record(list(root.servers)[0]).url);
  return {
    format: 'openapi',
    title: label(text(record(root.info).title) ?? 'OpenAPI'),
    baseUrl: server !== undefined && /^https?:\/\/[^{}]+$/iu.test(server) ? server : undefined,
    operations,
    omitted,
    unread,
  };
}
