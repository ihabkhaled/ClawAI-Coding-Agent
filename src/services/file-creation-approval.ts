import * as vscode from 'vscode';

import { reviewText } from '../core/approval-card';
import { planFileCreation } from '../core/file-creation';
import { FILE_CREATION_TOOL_NAME } from '../core/file-creation.constants';

import type { FileCreationPlan } from '../core/file-creation.types';
import type { ToolInvocation } from '../core/runtime/runtime-tool-contracts';

/** The workspace folder has no path of its own, so it is named in words. */
export function fileCreationFolder(plan: FileCreationPlan): string {
  return plan.folder === '' ? vscode.l10n.t('the workspace folder') : reviewText(plan.folder);
}

/** Said wherever a file is about to be created: the text does not only pass through. */
export function fileCreationKeptNotice(): string {
  return vscode.l10n.t(
    'The text is sent to your ClawAI server, which keeps it in your file history.',
  );
}

function sizeLine(argumentsValue: ToolInvocation['arguments']): string {
  const { sourcePath, text } = argumentsValue;
  if (typeof sourcePath === 'string') {
    return vscode.l10n.t('Text to send: read from {0}', reviewText(sourcePath));
  }
  const bytes = typeof text === 'string' ? Buffer.byteLength(text, 'utf8') : 0;
  return vscode.l10n.t('Text to send: {0} bytes', String(bytes));
}

/**
 * The first lines of the approval card for a file to create: its name, format,
 * folder and size. Nothing for another tool, or for a path the tool will refuse;
 * the card then still shows every argument as it was given.
 */
export function fileCreationApprovalLines(
  invocation: Pick<ToolInvocation, 'toolName' | 'operation' | 'arguments'>,
): string[] {
  if (invocation.toolName !== FILE_CREATION_TOOL_NAME || invocation.operation !== 'create') {
    return [];
  }
  const { path, format } = invocation.arguments;
  if (typeof path !== 'string') return [];
  let plan: FileCreationPlan;
  try {
    plan = planFileCreation({ path, ...(typeof format === 'string' ? { format } : {}) });
  } catch {
    return [];
  }
  return [
    vscode.l10n.t('File: {0}', reviewText(plan.name)),
    vscode.l10n.t('Format: {0}', plan.spec.server),
    vscode.l10n.t('Folder: {0}', fileCreationFolder(plan)),
    sizeLine(invocation.arguments),
    fileCreationKeptNotice(),
  ];
}
