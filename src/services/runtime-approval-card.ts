import * as vscode from 'vscode';

import { APPROVAL_PREVIEW_CHARACTERS } from '../core/process-tool.constants';
import { redactText } from '../core/redaction';

import type { ApprovalEffectSummary } from '../core/approval-broker';
import type { PolicyRequest } from '../core/policy-v2';

const BROWSER_TOOL = 'workspace.browser';
const SHELL_TOOL = 'workspace.shell';
const HTTP_TOOL = 'http.request';
const SSH_TOOL = 'ssh.read';
const CONTRACT_TOOL = 'workspace.contract';

/** What the person reads the effect as, one short line. */
function purposeOf(tool: string, operation: string): string {
  if (tool === SSH_TOOL) return vscode.l10n.t('Read a server over SSH');
  if (tool === CONTRACT_TOOL) return vscode.l10n.t('Check an API against its contract file');
  if (tool === SHELL_TOOL) return vscode.l10n.t('Run a shell script');
  if (tool === HTTP_TOOL && operation === 'send') {
    return vscode.l10n.t('Send data to a web server');
  }
  if (tool === HTTP_TOOL) return vscode.l10n.t('Read from a web server');
  if (tool === BROWSER_TOOL && operation === 'navigate') {
    return vscode.l10n.t('Open a page in the browser');
  }
  return vscode.l10n.t('Run {0}', `${tool} ${operation}`);
}

/** What it touches: the hosts it reaches, else the paths it names, else the tool itself. */
function targetOf(request: PolicyRequest): string {
  const subject = request.subject;
  if (subject === undefined) return request.scope.targetId;
  if (subject.domains.length > 0) return subject.domains.join(', ');
  if (subject.paths.length > 0) return subject.paths.slice(0, 3).join(', ');
  return `${subject.tool} ${subject.operation}`;
}

/**
 * The exact text to review: the script or command, with anything secret-shaped
 * hidden. A detail arrives already masked by whoever built it; redacting it
 * again would hide whatever follows a marker on the same line.
 */
function previewOf(request: PolicyRequest, detail: string | undefined): string | undefined {
  const command = request.subject?.command ?? '';
  const redacted = redactText(command);
  const text = detail === undefined ? redacted : `${redacted}\n${detail}`;
  if (text.length === 0) return undefined;
  return text.length > APPROVAL_PREVIEW_CHARACTERS
    ? `${text.slice(0, APPROVAL_PREVIEW_CHARACTERS)}\n…`
    : text;
}

/**
 * The summary the approval card shows for one tool effect.
 *
 * The card used to say only the effect class ("local-mutation") and the target
 * id ("target:workspace"), so a person approving a shell script or a request to
 * a server could not see which one it was, or what it would run. The subject
 * the policy already holds carries all of it: the tool, the operation, the
 * hosts and the command. Showing it costs nothing and is what makes an
 * approval an informed one.
 */
export function describeRuntimeEffect(
  request: PolicyRequest,
  detail?: string,
): ApprovalEffectSummary {
  const subject = request.subject;
  const preview = previewOf(request, detail);
  return {
    purpose: subject === undefined ? request.effect : purposeOf(subject.tool, subject.operation),
    target: targetOf(request),
    risk: request.risk,
    sideEffects: [request.effect],
    reversibility: request.reversible ? 'reversible' : 'irreversible',
    ...(preview === undefined ? {} : { sanitizedPreview: preview }),
  };
}
