import * as vscode from 'vscode';

import { VscodePlanDocumentAdapter } from '../../infrastructure/plan-document-adapter';
import { withFailureNotice } from '../command-failure-notice';
import { PlanCommentService } from '../plan-comment-service';
import { PlanConversation } from '../plan-conversation';
import { PlanExecutionLock } from '../plan-execution-lock';
import { planReviewMessage } from '../plan-review-messages';

import type { RegisterFeature } from '../feature-host.types';
import type { PlanReviewOutcome } from '../plan-comment-service.types';

async function report(outcome: PlanReviewOutcome): Promise<void> {
  const message = planReviewMessage(outcome);
  if (message === undefined) return;
  if (message.severity === 'warning') await vscode.window.showWarningMessage(message.text);
  else await vscode.window.showInformationMessage(message.text);
}

async function editSelectedLine(
  documents: VscodePlanDocumentAdapter,
  service: PlanCommentService,
): Promise<PlanReviewOutcome | undefined> {
  const index = documents.selectedLine();
  const line = index === undefined ? undefined : service.line(index);
  if (index === undefined || line === undefined) return 'no-review';
  const text = await vscode.window.showInputBox({
    title: vscode.l10n.t('Edit line {0} of the plan', String(index + 1)),
    value: line.text,
    ignoreFocusOut: true,
  });
  return text === undefined ? undefined : service.editLine(line.revision, index, text);
}

async function approvePlan(service: PlanCommentService): Promise<PlanReviewOutcome | undefined> {
  const ready = service.approvable();
  if (!ready.ok) return ready.outcome;
  const approve = vscode.l10n.t('Approve and start');
  const choice = await vscode.window.showWarningMessage(
    vscode.l10n.t(
      'Approve this plan and start the work? ClawAI returns to the approval mode you used before the review.',
    ),
    { modal: true },
    approve,
  );
  return choice === approve ? service.approve(ready.revision) : undefined;
}

function addComment(
  documents: VscodePlanDocumentAdapter,
  service: PlanCommentService,
  argument: unknown,
): PlanReviewOutcome | undefined {
  const pending = documents.readReply(argument);
  if (pending === undefined) return 'no-review';
  const refusal = service.commentRefusal(pending.comment);
  if (refusal === undefined) pending.accept();
  return refusal;
}

/** Comment on a plan before it runs: the plan as a document, and the lock behind it. */
export const registerPlanComments: RegisterFeature = (host) => {
  const documents = new VscodePlanDocumentAdapter();
  const service = new PlanCommentService(
    documents,
    new PlanConversation(host),
    new PlanExecutionLock(host.configuration, host.coordinator.sessionControls),
  );
  const command = (
    id: string,
    step: (argument: unknown) => Promise<PlanReviewOutcome | undefined>,
  ): vscode.Disposable =>
    vscode.commands.registerCommand(id, (argument: unknown) =>
      withFailureNotice(async () => {
        if (!vscode.workspace.isTrusted) {
          await vscode.window.showInformationMessage(
            vscode.l10n.t('Reviewing a plan needs a trusted workspace.'),
          );
          return;
        }
        const outcome = await step(argument);
        if (outcome !== undefined) await report(outcome);
      }),
    );
  return [
    documents,
    command('clawAI.openPlanForComments', () => service.review()),
    command('clawAI.editPlanLine', () => editSelectedLine(documents, service)),
    command('clawAI.sendPlanComments', () => service.sendComments()),
    command('clawAI.approvePlan', () => approvePlan(service)),
    command('clawAI.addPlanComment', (argument) =>
      Promise.resolve(addComment(documents, service, argument)),
    ),
    command('clawAI.deletePlanComment', (argument) => {
      documents.removeThread(argument);
      return Promise.resolve(undefined);
    }),
  ];
};
