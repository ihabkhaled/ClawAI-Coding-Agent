import { CONTRACT_TOOL_PROPERTIES } from '../sdk/contract-tool.constants';

import type { RuntimeJsonObject } from '../core/runtime/runtime-tool-contracts';

/** The user setting that switches the editor's contract checks on. */
export const CONTRACT_SETTING = 'clawAI.tools.contractChecksEnabled';

export const CONTRACT_INPUT_SCHEMA: RuntimeJsonObject = {
  type: 'object',
  additionalProperties: false,
  properties: {
    ...CONTRACT_TOOL_PROPERTIES,
    rootKey: {
      type: 'string',
      maxLength: 100,
      description: 'Workspace root; default workspace-1.',
    },
  },
  required: ['path'],
};
