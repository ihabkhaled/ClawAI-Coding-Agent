import { approvalCardText, visibleText } from '../core/approval-card';
import { APPROVAL_NOT_SHOWABLE_MESSAGE } from '../core/approval-card.constants';
import { redactText } from '../core/redaction';
import { boundedRuntimeJsonObject } from '../core/runtime/runtime-json-value';

import type { ApprovalCardLabels } from '../core/approval-card.types';
import type { AgentApprovalRequest } from '../sdk/workspace-toolkit.types';
import type { HeadlessIo } from './headless-args.types';

/** The command line is English only. */
const CARD_LABELS: ApprovalCardLabels = {
  host: (value) => `Host: ${value}`,
  page: (origin) => `Page: ${origin}`,
  pageUnknown: () => 'Page: unknown',
  mcpServer: (value) => `MCP server: ${value}`,
  mcpTool: (value) => `MCP tool: ${value}`,
  mcpTargets: (value) => `Targets named in the arguments: ${value}`,
  remoteCommand: (value) => `Runs on the server: ${value}`,
  fingerprint: (value) => `Fingerprint: ${value}`,
};

/** The most argument text one approval question may carry; a bigger call is denied, not cut. */
const CARD_ARGUMENT_BYTES = 262_144; // invariant(security): a card must stay readable in full

/** Every argument of the call, or undefined when it cannot all be shown. */
function cardOf(request: AgentApprovalRequest): string | undefined {
  const checked = boundedRuntimeJsonObject(CARD_ARGUMENT_BYTES).safeParse(request.arguments);
  if (!checked.success) return undefined;
  try {
    return approvalCardText({ ...request, arguments: checked.data }, CARD_LABELS);
  } catch {
    return undefined;
  }
}

/**
 * The whole question: what would be written to protected files, the call, every
 * argument in full, and the call again. The name is repeated because a long
 * argument scrolls the first line away, and each argument line starts with a bar so
 * that no argument can pose as the question.
 */
function questionFor(request: AgentApprovalRequest, card: string): string {
  const call = visibleText(`${request.toolName}.${request.operation}`);
  const targets = request.protectedPaths ?? [];
  const warning =
    targets.length === 0
      ? ''
      : `Protected files, which can run code later or change what the agent may do: ${visibleText(redactText(JSON.stringify(targets)))}\n`;
  const lines = card.split('\n').map((line) => `  | ${line}`);
  return `${warning}Allow ${call}, with exactly this:\n${lines.join('\n')}\nAllow ${call}? [y/N] `;
}

/**
 * The SDK approval callback, backed by a person at a terminal.
 *
 * With nobody to ask (`io.confirm` absent: there is no terminal) every call
 * that needs approval is denied. A pipeline that has not said what it allows
 * must not be assumed to allow everything. A call that cannot be shown in full is
 * denied too. Questions are asked one at a time, so an answer has one meaning.
 */
export function approvalFrom(io: HeadlessIo): (request: AgentApprovalRequest) => Promise<boolean> {
  let previous: Promise<unknown> = Promise.resolve();
  const ask = async (request: AgentApprovalRequest): Promise<boolean> => {
    if (io.confirm === undefined) return false;
    const card = cardOf(request);
    if (card !== undefined) return io.confirm(questionFor(request, card));
    io.stderr(`${APPROVAL_NOT_SHOWABLE_MESSAGE}\n`);
    return false;
  };
  return (request) => {
    const answer = previous.then(() => ask(request));
    previous = answer.catch(() => false);
    return answer;
  };
}
