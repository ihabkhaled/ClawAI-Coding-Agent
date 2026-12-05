import { z } from 'zod';

import { redactText } from '../core/redaction';
import { importContract } from '../sdk/contract-import';
import { runContract } from '../sdk/contract-runner';
import { parseHostRules } from '../sdk/http-host-rules';
import { createHttpTool } from '../sdk/http-tool';

import {
  CONTRACT_CHECK_OPERATION,
  CONTRACT_INPUT_SCHEMA,
  CONTRACT_LIST_OPERATION,
  CONTRACT_OTHER_HOST_MESSAGE,
  CONTRACT_SETTING,
  CONTRACT_TOOL_DESCRIPTION,
  CONTRACT_TOOL_NAME,
} from './contract-tool.constants';

import type { ToolDefinition, ToolInvocation } from '../core/runtime/runtime-tool-contracts';
import type { ContractCollection, ContractOperation } from '../sdk/contract-tool.types';
import type {
  RuntimeToolExecutionOutput,
  RuntimeToolExecutorPort,
} from '../services/runtime-tool-dispatcher';
import type { ContractToolSettings } from './contract-tool-executor.types';

export const contractToolDefinition: ToolDefinition = {
  schemaVersion: '2.0',
  name: CONTRACT_TOOL_NAME,
  version: '1.0.0',
  description: CONTRACT_TOOL_DESCRIPTION,
  operations: [CONTRACT_LIST_OPERATION, CONTRACT_CHECK_OPERATION],
  riskClasses: ['network'],
  targetIds: ['target:workspace'],
  inputSchema: CONTRACT_INPUT_SCHEMA,
};

const argumentsSchema = z
  .object({
    path: z.string().min(1).max(4_096),
    url: z
      .url({ protocol: /^https?$/u })
      .max(2_048)
      .optional(),
    rootKey: z.string().min(1).max(100).default('workspace-1'),
  })
  .strict();

/** An operation that names its own host is not sent: the person approved `url` only. */
function heldTo(operation: ContractOperation, origin: string): ContractOperation {
  const { target } = operation;
  if (!/^[a-z][a-z0-9+.-]*:\/\//iu.test(target)) return operation;
  const same = URL.canParse(target) && new URL(target).origin === origin;
  return same ? operation : { ...operation, unresolved: CONTRACT_OTHER_HOST_MESSAGE };
}

function listed(collection: ContractCollection): RuntimeToolExecutionOutput {
  return {
    structured: {
      format: collection.format,
      title: redactText(collection.title),
      omitted: collection.omitted,
      unread: collection.unread.map((name) => redactText(name)),
      operations: collection.operations.map(({ name, method }) => ({
        name: redactText(name),
        method,
      })),
    },
  };
}

/**
 * `workspace.contract`: read a contract file and check an API against it. No
 * approval callback is passed to the runner, so a method that changes data is
 * never sent from here.
 */
export class ContractToolExecutor implements RuntimeToolExecutorPort {
  constructor(
    private readonly settings: ContractToolSettings,
    private readonly resolveRoot: (key: string) => string,
  ) {}

  async execute(
    invocation: ToolInvocation,
    signal?: AbortSignal,
  ): Promise<RuntimeToolExecutionOutput> {
    const { toolName, operation } = invocation;
    if (toolName !== CONTRACT_TOOL_NAME) throw new Error('Unknown contract tool');
    if (operation !== CONTRACT_LIST_OPERATION && operation !== CONTRACT_CHECK_OPERATION) {
      throw new Error('Unknown contract operation');
    }
    if (!this.settings.enabled()) {
      throw new Error(`${CONTRACT_TOOL_NAME} is off. The user turns it on: ${CONTRACT_SETTING}.`);
    }
    const input = argumentsSchema.parse(invocation.arguments);
    const collection = await importContract(this.resolveRoot(input.rootKey), input.path, {
      rebase: input.url !== undefined,
    });
    if (operation === CONTRACT_LIST_OPERATION) return listed(collection);
    return this.check(collection, input.url, signal);
  }

  private async check(
    collection: ContractCollection,
    url: string | undefined,
    signal: AbortSignal | undefined,
  ): Promise<RuntimeToolExecutionOutput> {
    if (url === undefined) throw new Error('Operation "check" needs url, the base URL to check.');
    const rules = parseHostRules(this.settings.httpAllowHosts());
    if (typeof rules === 'string') throw new Error(rules);
    const { origin } = new URL(url);
    const report = await runContract(
      { ...collection, operations: collection.operations.map((item) => heldTo(item, origin)) },
      { enabled: true, http: createHttpTool({ rules }), baseUrl: url, signal },
    );
    return { structured: { ...report } };
  }
}
