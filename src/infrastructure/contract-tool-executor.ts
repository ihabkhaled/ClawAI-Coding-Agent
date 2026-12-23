import { z } from 'zod';

import { contractArgumentsSchema, runContractTool } from '../sdk/contract-tool';
import {
  CONTRACT_CHECK_OPERATION,
  CONTRACT_LIST_OPERATION,
  CONTRACT_TOOL_DESCRIPTION,
  CONTRACT_TOOL_NAME,
} from '../sdk/contract-tool.constants';

import { CONTRACT_INPUT_SCHEMA, CONTRACT_SETTING } from './contract-tool.constants';

import type { ToolDefinition, ToolInvocation } from '../core/runtime/runtime-tool-contracts';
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

const argumentsSchema = contractArgumentsSchema.extend({
  rootKey: z.string().min(1).max(100).default('workspace-1'),
});

/** `workspace.contract` in the editor: the user's setting and workspace folders around the shared tool. */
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
    const structured = await runContractTool(
      { operation, path: input.path, url: input.url },
      {
        workspace: this.resolveRoot(input.rootKey),
        httpAllowHosts: this.settings.httpAllowHosts(),
        signal,
      },
    );
    return { structured };
  }
}
