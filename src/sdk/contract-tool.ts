import { z } from 'zod';

import { redactText } from '../core/redaction';

import { importContract } from './contract-import';
import { runContract } from './contract-runner';
import {
  CONTRACT_CHECK_OPERATION,
  CONTRACT_LIST_OPERATION,
  CONTRACT_OTHER_HOST_MESSAGE,
} from './contract-tool.constants';
import { parseHostRules } from './http-host-rules';
import { createHttpTool } from './http-tool';

import type {
  ContractCollection,
  ContractOperation,
  ContractToolCall,
  ContractToolOptions,
} from './contract-tool.types';

/** What a call may carry. The editor extends it with its workspace root key. */
export const contractArgumentsSchema = z
  .object({
    path: z.string().min(1).max(4_096),
    url: z
      .url({ protocol: /^https?$/u })
      .max(2_048)
      .optional(),
  })
  .strict();

/** An operation that names its own host is not sent: the person approved `url` only. */
function heldTo(operation: ContractOperation, origin: string): ContractOperation {
  const { target } = operation;
  if (!/^[a-z][a-z0-9+.-]*:\/\//iu.test(target)) return operation;
  const same = URL.canParse(target) && new URL(target).origin === origin;
  return same ? operation : { ...operation, unresolved: CONTRACT_OTHER_HOST_MESSAGE };
}

function listed(collection: ContractCollection): Readonly<Record<string, unknown>> {
  return {
    format: collection.format,
    title: redactText(collection.title),
    omitted: collection.omitted,
    unread: collection.unread.map((name) => redactText(name)),
    operations: collection.operations.map(({ name, method }) => ({
      name: redactText(name),
      method,
    })),
  };
}

async function check(
  collection: ContractCollection,
  url: string | undefined,
  options: ContractToolOptions,
): Promise<Readonly<Record<string, unknown>>> {
  if (url === undefined) throw new Error('Operation "check" needs url, the base URL to check.');
  const rules = parseHostRules(options.httpAllowHosts);
  if (typeof rules === 'string') throw new Error(rules);
  const { origin } = new URL(url);
  const report = await runContract(
    { ...collection, operations: collection.operations.map((item) => heldTo(item, origin)) },
    { enabled: true, http: createHttpTool({ rules }), baseUrl: url, signal: options.signal },
  );
  return { ...report };
}

/**
 * `workspace.contract`, shared by the editor and the SDK: read a contract file
 * and check an API against it. No approval callback is passed to the runner, so
 * a method that changes data is never sent from here. The caller has already
 * checked the user's own switch.
 */
export async function runContractTool(
  call: ContractToolCall,
  options: ContractToolOptions,
): Promise<Readonly<Record<string, unknown>>> {
  const { operation } = call;
  if (operation !== CONTRACT_LIST_OPERATION && operation !== CONTRACT_CHECK_OPERATION) {
    throw new Error('Unknown contract operation');
  }
  const collection = await importContract(options.workspace, call.path, {
    rebase: call.url !== undefined,
  });
  return operation === CONTRACT_LIST_OPERATION
    ? listed(collection)
    : check(collection, call.url, options);
}
