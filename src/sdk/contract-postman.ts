import {
  CONTRACT_MAX_DEPTH,
  CONTRACT_MAX_OPERATIONS,
  CONTRACT_SECRET_NAME,
} from './contract-tool.constants';
import { keepHeader, label, list, record, text } from './contract-values';

import type { ContractCollection, ContractOperation } from './contract-tool.types';
import type { ContractVariables, JsonRecord } from './contract-values.types';

function filled(value: string, variables: ReadonlyMap<string, string>): string {
  return value.replace(/\{\{([^{}]+)\}\}/gu, (whole, name: string) =>
    CONTRACT_SECRET_NAME.test(name) ? whole : (variables.get(name) ?? whole),
  );
}

/** The name as the server reads it: `to%6Ben` is `token`. */
function decodedName(pair: string): string {
  const [name = ''] = new URLSearchParams(pair).keys();
  return name;
}

function withoutSecrets(target: string): string {
  const [path = '', ...rest] = (target.split('#')[0] ?? '').split('?');
  const query = rest
    .join('?')
    .split('&')
    .filter((pair) => pair !== '' && !CONTRACT_SECRET_NAME.test(decodedName(pair)))
    .join('&');
  return query === '' ? path : `${path}?${query}`;
}

/** With a base URL given by the caller, only the path and query of the file's URL are used. */
function targetOf(raw: string, variables: ReadonlyMap<string, string>, rebase: boolean): string {
  const path = rebase ? raw.replace(/^(?:\{\{[^{}]+\}\}|[a-z]+:\/\/[^/?#]*)/iu, '') : raw;
  const target = withoutSecrets(filled(path, variables));
  return rebase && !target.startsWith('/') ? `/${target}` : target;
}

function documentedStatuses(item: JsonRecord): readonly string[] {
  const codes = list(item.response).flatMap((response) => {
    const code = record(response).code;
    return typeof code === 'number' ? [String(code)] : [];
  });
  return [...new Set(codes)];
}

function operationOf(
  item: JsonRecord,
  variables: ReadonlyMap<string, string>,
  rebase: boolean,
): ContractOperation {
  const request = record(item.request);
  const url = text(request.url) ?? text(record(request.url).raw) ?? '';
  const method = (text(request.method) ?? 'GET').toUpperCase();
  const headers: Record<string, string> = {};
  for (const header of list(request.header).map(record)) {
    if (header.disabled !== true) keepHeader(headers, header.key, header.value);
  }
  const raw = text(record(request.body).raw);
  const target = targetOf(url, variables, rebase);
  const unresolved = url === '' || /\{\{|\/:/u.test(target);
  return {
    name: label(text(item.name) ?? method),
    method,
    target,
    headers,
    body: raw === undefined ? undefined : filled(raw, variables),
    statuses: documentedStatuses(item),
    contentTypes: [],
    requiredKeys: [],
    propertyTypes: [],
    bodyStatus: undefined,
    unresolved: unresolved ? 'The URL has a variable with no usable value.' : undefined,
  };
}

/** The requests of a folder tree; a folder nested too deep to read is named in `unread`. */
function requests(
  items: readonly unknown[],
  depth: number,
  out: JsonRecord[],
  unread: string[],
): JsonRecord[] {
  for (const item of items.map(record)) {
    if (item.request !== undefined) out.push(item);
    else if (depth + 1 < CONTRACT_MAX_DEPTH) requests(list(item.item), depth + 1, out, unread);
    else if (list(item.item).length > 0) unread.push(label(text(item.name) ?? 'folder'));
  }
  return out;
}

/** The requests of a Postman v2 collection. Its auth blocks and scripts are never read. */
export function postmanCollection(
  root: JsonRecord,
  given: ContractVariables,
  rebase: boolean,
): ContractCollection {
  const own = list(root.variable)
    .map(record)
    .flatMap((entry): [string, string][] => {
      const key = text(entry.key);
      return key === undefined || typeof entry.value !== 'string' ? [] : [[key, entry.value]];
    });
  const variables = new Map([...own, ...Object.entries(given)]);
  const unread: string[] = [];
  const all = requests(list(root.item), 0, [], unread);
  return {
    format: 'postman',
    title: label(text(record(root.info).name) ?? 'Postman collection'),
    baseUrl: undefined,
    operations: all
      .slice(0, CONTRACT_MAX_OPERATIONS)
      .map((item) => operationOf(item, variables, rebase)),
    omitted:
      Math.max(0, all.length - CONTRACT_MAX_OPERATIONS) +
      Math.max(0, unread.length - CONTRACT_MAX_OPERATIONS),
    unread: unread.slice(0, CONTRACT_MAX_OPERATIONS),
  };
}
