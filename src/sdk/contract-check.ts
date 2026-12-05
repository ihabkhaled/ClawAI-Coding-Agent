import { record, text } from './contract-values';

import type { ContractOperation } from './contract-tool.types';
import type { JsonRecord } from './contract-values.types';

function statusProblem(operation: ContractOperation, status: number): string | undefined {
  const documented = operation.statuses.map((entry) => entry.toUpperCase());
  const passes =
    documented.length === 0
      ? status >= 200 && status < 300
      : documented.includes(String(status)) ||
        documented.includes(`${String(Math.floor(status / 100))}XX`);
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

function jsonObject(source: string): object | undefined {
  try {
    const body: unknown = JSON.parse(source);
    return typeof body === 'object' && body !== null && !Array.isArray(body) ? body : undefined;
  } catch {
    return undefined;
  }
}

/** Only for a complete 2xx JSON object: a cut or unreadable body proves nothing either way. */
function keyProblem(operation: ContractOperation, response: JsonRecord): string | undefined {
  const status = Number(response.status);
  if (operation.method === 'HEAD' || status < 200 || status >= 300) return undefined;
  if (response.truncated === true) return undefined;
  const body = jsonObject(text(response.bodyText) ?? '');
  if (body === undefined) return undefined;
  const missing = operation.requiredKeys.filter((key) => !Object.hasOwn(body, key));
  return missing.length === 0
    ? undefined
    : `The response is missing ${missing.join(', ').slice(0, 200)}.`;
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
  return [
    statusProblem(operation, status),
    typeProblem(operation, response),
    keyProblem(operation, response),
  ].filter((problem): problem is string => problem !== undefined);
}
