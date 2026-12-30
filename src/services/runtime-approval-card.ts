import * as vscode from 'vscode';

import {
  approvalCardText,
  reviewText,
  shortenLongValues,
  visibleText,
} from '../core/approval-card';
import { FILE_CREATION_TOOL_NAME } from '../core/file-creation.constants';
import { MCP_TOOL_NAME } from '../core/mcp/mcp.constants';
import { APPROVAL_PREVIEW_CHARACTERS, PROCESS_TOOL_NAME } from '../core/process-tool.constants';
import { redactText } from '../core/redaction';

import { fileCreationApprovalLines } from './file-creation-approval';

import type { ApprovalEffectSummary } from '../core/approval-broker';
import type { ApprovalCardLabels } from '../core/approval-card.types';
import type { PolicyRequest } from '../core/policy-v2';
import type { ToolInvocation } from '../core/runtime/runtime-tool-contracts';

const SHOWN_PATHS = 3;

/** Names the plan on the headline: the arguments below it name the model, length and shape. */
function mediaPurpose(operation: string): string {
  if (operation === 'image') return vscode.l10n.t('Create an image. This uses your plan');
  if (operation === 'audio') return vscode.l10n.t('Create an audio clip. This uses your plan');
  if (operation === 'video') return vscode.l10n.t('Create a video. This uses your plan');
  return vscode.l10n.t('List the models that can create media');
}

/** What the person reads the effect as, one short line, for the tools that have one. */
const PURPOSES: Readonly<Record<string, (operation: string) => string>> = {
  'http.request': (operation) =>
    operation === 'send'
      ? vscode.l10n.t('Send data to a web server')
      : vscode.l10n.t('Read from a web server'),
  'runtime.agents': () => vscode.l10n.t('Start sub-agents'),
  'runtime.schedule': (operation) =>
    operation === 'delete'
      ? vscode.l10n.t('Delete a scheduled task')
      : vscode.l10n.t('Schedule a task that runs later'),
  'ssh.read': () => vscode.l10n.t('Read a server over SSH'),
  'workspace.browser': (operation) =>
    operation === 'navigate'
      ? vscode.l10n.t('Open a page in the browser')
      : vscode.l10n.t('Act on a web page: {0}', operation),
  'workspace.command': () => vscode.l10n.t('Run a command'),
  'workspace.container': (operation) => vscode.l10n.t('Use containers: {0}', operation),
  'workspace.contract': () => vscode.l10n.t('Check an API against its contract file'),
  [FILE_CREATION_TOOL_NAME]: () => vscode.l10n.t('Create a file with ClawAI'),
  'workspace.create-media': mediaPurpose,
  'workspace.database': (operation) => vscode.l10n.t('Use a database: {0}', operation),
  'workspace.editor': (operation) =>
    operation === 'debugger'
      ? vscode.l10n.t('Read the paused debugger: call stack and variables')
      : vscode.l10n.t('Read the last terminal commands and their output'),
  'workspace.git': (operation) => vscode.l10n.t('Use Git: {0}', operation),
  'workspace.pull-request': (operation) => vscode.l10n.t('Work on a pull request: {0}', operation),
  'workspace.shell': () => vscode.l10n.t('Run a shell script'),
};

/** The headline of an MCP call names the tool and its server, so "Run runtime.mcp call" never stands alone. */
function mcpPurpose(request: PolicyRequest): string | undefined {
  const subject = request.subject;
  if (subject?.tool !== MCP_TOOL_NAME) return undefined;
  if (subject.operation === 'servers') return vscode.l10n.t('List the configured MCP servers');
  const [, server = '?', tool = '?'] = (subject.command ?? '').split(' ');
  const shown = (part: string): string => reviewText(part);
  return subject.operation === 'tools'
    ? vscode.l10n.t('Start MCP server {0} and list its tools', shown(server))
    : vscode.l10n.t('Call MCP tool {0} on server {1}', shown(tool), shown(server));
}

function purposeOf(tool: string, operation: string): string {
  return PURPOSES[tool]?.(operation) ?? vscode.l10n.t('Run {0}', `${tool} ${operation}`);
}

/** What it touches: the hosts it reaches, else the paths it names, else the tool itself. */
function targetOf(request: PolicyRequest): string {
  const subject = request.subject;
  if (subject === undefined) return request.scope.targetId;
  if (subject.domains.length > 0) return visibleText(subject.domains.join(', '));
  // An empty path (the workspace root) would show as a lone comma.
  const paths = subject.paths.filter((path) => path.trim() !== '');
  if (paths.length > 0) {
    const more = paths.length - SHOWN_PATHS;
    const shown = reviewText(paths.slice(0, SHOWN_PATHS).join(', '));
    return more > 0 ? `${shown} (+${String(more)})` : shown;
  }
  return `${subject.tool} ${subject.operation}`;
}

function cardLabels(): ApprovalCardLabels {
  return {
    host: (value) => vscode.l10n.t('Host contacted: {0}', value),
    page: (origin) => vscode.l10n.t('Page, as last seen: {0}', origin),
    pageUnknown: () => vscode.l10n.t('Page: not known. Look at the browser before you approve.'),
    mcpServer: (value) => vscode.l10n.t('MCP server: {0}', value),
    mcpTool: (value) => vscode.l10n.t('MCP tool: {0}', value),
    mcpTargets: (value) => vscode.l10n.t('Targets named in the arguments: {0}', value),
    remoteCommand: (value) => vscode.l10n.t('Command on the server: {0}', value),
    fingerprint: (value) => vscode.l10n.t('Fingerprint of this exact call: {0}', value),
  };
}

/** Every argument of a tool call, for its card. Throws when it cannot be shown honestly. */
export function runtimeApprovalDetail(invocation: ToolInvocation, pageOrigin?: string): string {
  return [
    ...fileCreationApprovalLines(invocation),
    approvalCardText(invocation, cardLabels(), pageOrigin),
  ].join('\n');
}

/**
 * The whole text to review. A detail arrives already masked by whoever built it;
 * redacting it again would hide whatever follows a marker on the same line. Only
 * an MCP or process detail adds to the command: every other one contains it.
 */
export function approvalPreviewText(request: PolicyRequest, detail?: string): string {
  const command = redactText(request.subject?.command ?? '');
  if (detail === undefined) return visibleText(command);
  const tool = request.subject?.tool;
  return tool === MCP_TOOL_NAME || tool === PROCESS_TOOL_NAME
    ? `${visibleText(command)}\n${detail}`
    : detail;
}

/** The effect, and why this one is being asked when there is a reason to say. */
function sideEffectsOf({ effect, subject }: PolicyRequest): string[] {
  return [
    effect,
    ...(subject?.protectedPaths === undefined
      ? []
      : [vscode.l10n.t('Writes a file that can run code later or change what ClawAI may do')]),
    ...(subject?.otherRoot === true
      ? [vscode.l10n.t('In a workspace folder that is not the selected one')]
      : []),
    ...(subject?.webText === true
      ? [vscode.l10n.t('Asked because this conversation holds text from the web')]
      : []),
  ];
}

/**
 * The summary the approval card shows for one tool effect.
 *
 * The card used to say only the effect class ("local-mutation") and the target
 * id ("target:workspace"), so a person approving a shell script or a request to
 * a server could not see which one it was, or what it would run. The preview
 * here is bounded; `askWithFullText` is what shows a longer one in full.
 */
export function describeRuntimeEffect(
  request: PolicyRequest,
  detail?: string,
): ApprovalEffectSummary {
  const subject = request.subject;
  const { text: fitted, shortened } = shortenLongValues(approvalPreviewText(request, detail));
  const points = Array.from(fitted);
  const cut = points.length > APPROVAL_PREVIEW_CHARACTERS;
  const preview = cut ? `${points.slice(0, APPROVAL_PREVIEW_CHARACTERS).join('')}\n…` : fitted;
  return {
    purpose:
      mcpPurpose(request) ??
      (subject === undefined ? request.effect : purposeOf(subject.tool, subject.operation)),
    target: targetOf(request),
    risk: request.risk,
    sideEffects: sideEffectsOf(request),
    reversibility: request.reversible ? 'reversible' : 'irreversible',
    ...(preview === '' ? {} : { sanitizedPreview: preview }),
    ...(shortened || cut ? { truncated: true } : {}),
  };
}
