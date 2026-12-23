import * as vscode from 'vscode';

import { specIssue, specIssueRows } from '../core/spec-issue';
import {
  REPOSITORY_BODY_CHARS,
  REPOSITORY_COMMENT_CHARS,
  REPOSITORY_COMMENT_LIMIT,
} from '../sdk/pr-repository.constants';
import { createPrTool } from '../sdk/pr-tool';

import { runPullRequestCommand } from './pull-request-command';
import { ghRunner } from './pull-request-gh-runner';

import type { SpecIssue } from '../core/spec-issue.types';

function unreadable(detail: string): Error {
  return new Error(
    vscode.l10n.t(
      'The issue could not be read. Check that "gh" is installed and signed in. {0}',
      detail,
    ),
  );
}

/** Runs the pull request tool's read-only `issues` operation in the user's folder. */
function readIssues(
  workspace: string,
  args: Readonly<Record<string, unknown>>,
): Promise<Record<string, unknown>> {
  return createPrTool(ghRunner(runPullRequestCommand, true)).execute('issues', args, { workspace });
}

/** The number of an open issue: picked from the latest ones, or typed. */
async function pickIssueNumber(workspace: string): Promise<number | undefined> {
  const rows = specIssueRows(await readIssues(workspace, { state: 'open' }));
  if (!rows.ok) throw unreadable(rows.detail);
  const picks: (vscode.QuickPickItem & { readonly number?: number })[] = rows.value.map((row) => ({
    label: `#${String(row.number)} ${row.title}`,
    description: row.author,
    number: row.number,
  }));
  picks.push({ label: vscode.l10n.t('Type an issue number…') });
  const choice = await vscode.window.showQuickPick(picks, {
    placeHolder: vscode.l10n.t('Choose an issue to write a spec from'),
  });
  if (choice === undefined || choice.number !== undefined) return choice?.number;
  const typed = await vscode.window.showInputBox({
    title: vscode.l10n.t('Issue number'),
    validateInput: (value) =>
      /^#?[1-9]\d{0,8}$/u.test(value.trim()) ? undefined : vscode.l10n.t('Enter a whole number.'),
  });
  return typed === undefined ? undefined : Number(typed.trim().replace('#', ''));
}

/** Picks an issue, shows its exact words and its author, and returns it once the user agrees. */
export async function chooseSpecIssue(workspace: string): Promise<SpecIssue | undefined> {
  const number = await pickIssueNumber(workspace);
  if (number === undefined) return undefined;
  const issue = specIssue(await readIssues(workspace, { number }), {
    body: REPOSITORY_BODY_CHARS,
    comment: REPOSITORY_COMMENT_CHARS,
    comments: REPOSITORY_COMMENT_LIMIT,
  });
  if (!issue.ok) throw unreadable(issue.detail);
  const document = await vscode.workspace.openTextDocument({
    content: issue.value.text,
    language: 'plaintext',
  });
  await vscode.window.showTextDocument(document, { preview: true });
  const write = vscode.l10n.t('Write the spec');
  const choice = await vscode.window.showInformationMessage(
    vscode.l10n.t(
      'Write a spec from issue #{0} by {1}? Anyone can write an issue, so read it first.',
      String(issue.value.number),
      issue.value.author,
    ),
    {
      modal: true,
      ...(issue.value.cut
        ? { detail: vscode.l10n.t('The issue is long. Only the part that is shown is used.') }
        : {}),
    },
    write,
  );
  return choice === write ? issue.value : undefined;
}
