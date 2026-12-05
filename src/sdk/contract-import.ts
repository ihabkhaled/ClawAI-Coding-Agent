import { readFile, stat } from 'node:fs/promises';

import { containedPath } from '../core/workspace-containment';

import { openApiCollection } from './contract-openapi';
import { postmanCollection } from './contract-postman';
import { CONTRACT_MAX_FILE_BYTES } from './contract-tool.constants';
import { record, text } from './contract-values';

import type { ContractCollection } from './contract-tool.types';
import type { ContractImportOptions } from './contract-values.types';

/** Parses the text of an OpenAPI 3 or Postman v2 file. JSON only. */
export function parseContract(
  source: string,
  options: ContractImportOptions = {},
): ContractCollection {
  let json: unknown;
  try {
    json = JSON.parse(source.replace(/^\uFEFF/u, ''));
  } catch {
    // The parser's message quotes the file, which may hold a credential.
    throw new Error('The file is not valid JSON. YAML is not supported: export it as JSON.');
  }
  const root = record(json);
  const variables = options.variables ?? {};
  if (text(root.openapi)?.startsWith('3.') === true) return openApiCollection(root, variables);
  if (text(record(root.info).schema)?.includes('/collection/v2') === true) {
    return postmanCollection(root, variables, options.rebase === true);
  }
  throw new Error('The file is neither an OpenAPI 3 document nor a Postman v2 collection.');
}

/** Reads and parses a contract file that is really inside the workspace. */
export async function importContract(
  workspace: string,
  relativePath: string,
  options: ContractImportOptions = {},
): Promise<ContractCollection> {
  const file = containedPath(workspace, relativePath);
  const info = await stat(file);
  if (!info.isFile()) throw new Error('The contract path is not a file.');
  if (info.size > CONTRACT_MAX_FILE_BYTES) {
    throw new Error(`The contract file is over ${String(CONTRACT_MAX_FILE_BYTES)} bytes.`);
  }
  return parseContract(await readFile(file, 'utf8'), options);
}
