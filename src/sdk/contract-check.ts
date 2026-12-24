import { CONTRACT_MAX_LIST_ITEMS } from './contract-tool.constants';
import { record, text } from './contract-values';

import type { ContractOperation } from './contract-tool.types';
import type { JsonRecord } from './contract-values.types';

/** Whether a status is the documented one, or in the documented class such as `2XX`. */
function statusIn(documented: readonly string[], status: number): boolean {
  return (
    documented.includes(String(status)) ||
    documented.includes(`${String(Math.floor(status / 100))}XX`)
  );
}

function statusProblem(operation: ContractOperation, status: number): string | undefined {
  const documented = operation.statuses.map((entry) => entry.toUpperCase());
  const passes =
    documented.length === 0 ? status >= 200 && status < 300 : statusIn(documented, status);
  if (passes) return undefined;
  const expected = documented.length === 0 ? '2xx' : documented.join(', ').slice(0, 200);
  return `Status ${String(status)}, expected ${expected}.`;
}

function typeProblem(operation: ContractOperation, response: JsonRecord): string | undefined {
  if (operation.contentTypes.length === 0 || operation.method === 'HEAD') return undefined;
  const header = text(record(response.headers)['content-type']);
  const type = header?.split(';')[0]?.trim().toLowerCase();
  if (type === undefined || operation.contentTypes.includes(type)) return undefined;
  const expected = operation.contentTypes.join(', ').slice(0, 200);
  return `Content type ${type.slice(0, 80)}, expected ${expected}.`;
}

function jsonBody(source: string): unknown {
  try {
    return JSON.parse(source);
  } catch {
    return undefined;
  }
}

function jsonObject(value: unknown): JsonRecord | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? record(value)
    : undefined;
}

/**
 * The bodies to compare: a complete 2xx JSON object, or for a documented list its
 * first objects, answered with the status the documented body belongs to. A cut
 * or unreadable body proves nothing either way.
 */
function comparableBodies(
  operation: ContractOperation,
  response: JsonRecord,
): readonly JsonRecord[] {
  const status = Number(response.status);
  if (operation.method === 'HEAD' || status < 200 || status >= 300) return [];
  if (response.truncated === true) return [];
  const { bodyStatus } = operation;
  if (bodyStatus !== undefined && !statusIn([bodyStatus.toUpperCase()], status)) return [];
  const body = jsonBody(text(response.bodyText) ?? '');
  if (operation.bodyList !== true) return [jsonObject(body)].filter((item) => item !== undefined);
  if (!Array.isArray(body)) return [];
  return body
    .slice(0, CONTRACT_MAX_LIST_ITEMS)
    .map((item: unknown) => jsonObject(item))
    .filter((item): item is JsonRecord => item !== undefined);
}

function keyProblem(operation: ContractOperation, body: JsonRecord): string | undefined {
  const missing = operation.requiredKeys.filter((key) => !Object.hasOwn(body, key));
  return missing.length === 0
    ? undefined
    : `The response is missing ${missing.join(', ').slice(0, 200)}.`;
}

function jsonType(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return typeof value;
}

function hasType(value: unknown, type: string): boolean {
  return type === 'integer' ? Number.isInteger(value) : jsonType(value) === type;
}

/** Names the property and the two types, never the value: a value may be private. */
function propertyProblem(operation: ContractOperation, body: JsonRecord): string | undefined {
  const wrong = operation.propertyTypes
    .filter(({ name }) => Object.hasOwn(body, name))
    .filter(({ name, types }) => !types.some((type) => hasType(body[name], type)))
    .map(
      ({ name, types }) =>
        `${name.slice(0, 80)} is ${jsonType(body[name])}, expected ${types.join(' or ')}`,
    );
  return wrong.length === 0 ? undefined : `Wrong type: ${wrong.join('; ').slice(0, 400)}.`;
}

/** What the response does differently from the contract; empty means it holds. */
export function contractProblems(
  operation: ContractOperation,
  response: JsonRecord,
): readonly string[] {
  const status = response.status;
  if (typeof status !== 'number') {
    return [text(response.error) ?? text(record(response.error).message) ?? 'No response.'];
  }
  const bodies = comparableBodies(operation, response);
  const found = bodies.flatMap((body, index) =>
    [keyProblem(operation, body), propertyProblem(operation, body)]
      .filter((problem): problem is string => problem !== undefined)
      .map((problem) =>
        operation.bodyList === true ? `Item ${String(index)}: ${problem}` : problem,
      ),
  );
  return [
    statusProblem(operation, status),
    typeProblem(operation, response),
    // Two findings are enough: the same break in every item says nothing more.
    ...found.slice(0, 2),
  ].filter((problem): problem is string => problem !== undefined);
}
