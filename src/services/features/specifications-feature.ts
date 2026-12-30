import { randomBytes } from 'node:crypto';

import * as vscode from 'vscode';

import { SpecsView } from '../../views/specs-view';
import { withFailureNotice } from '../command-failure-notice';
import { panelPagesFor } from '../panel-pages/panel-page-registry';
import { treeRow } from '../panel-pages/tree-rows';
import { SpecAgent } from '../spec-agent';
import { SpecApprovals } from '../spec-approvals';
import { SpecCommands } from '../spec-commands';
import { SpecFiles } from '../spec-files';
import { specStepLabel } from '../spec-messages';
import { SpecService } from '../spec-service';

import type { PanelPage, PanelPageRow } from '../../core/panel-page.types';
import type { SpecTreeItem } from '../../views/specs-view';
import type { RegisterFeature } from '../feature-host.types';
import type { SpecKey } from '../spec-service.types';

const BOUNDARY_BYTES = 12;

async function confirmByPerson(question: string): Promise<boolean> {
  const yes = vscode.l10n.t('Yes, it is done');
  const choice = await vscode.window.showInformationMessage(
    vscode.l10n.t(
      'Is this task done? {0}',
      question === '' ? vscode.l10n.t('Look at the result.') : question,
    ),
    { modal: true },
    yes,
  );
  return choice === yes;
}

/** The Specs view as a page: each spec, its three steps and its tasks, indented. */
async function specsPage(view: SpecsView): Promise<PanelPage> {
  const rows: PanelPageRow[] = [];
  const walk = async (item: SpecTreeItem | undefined, depth: number): Promise<void> => {
    for (const child of await view.getChildren(item)) {
      rows.push(treeRow(child, depth));
      await walk(child, depth + 1);
    }
  };
  await walk(undefined, 0);
  return {
    title: vscode.l10n.t('Specs'),
    sections: [{ rows }],
    footer: [{ label: vscode.l10n.t('New spec'), command: 'clawAI.newSpec', leaves: true }],
  };
}

/**
 * Specs: requirements, design and tasks, written one at a time into
 * `.clawai/specs/<name>/`, each approved by the user before the next, then the
 * tasks one by one. Approval lives in the user's own state, never in the repo.
 */
export const registerSpecifications: RegisterFeature = (host) => {
  // The view and the service need each other: rows are read lazily, after both exist.
  const later: { service?: SpecService } = {};
  const view = new SpecsView(async () => (await later.service?.overview()) ?? []);
  const files = new SpecFiles(host);
  const agent = new SpecAgent(host, () => {
    void vscode.window.showWarningMessage(
      vscode.l10n.t(
        'ClawAI could not return to your earlier approval mode and stays in Plan mode. Choose the mode again.',
      ),
    );
  });
  const service = new SpecService({
    files,
    approvals: new SpecApprovals(host.context.workspaceState),
    agent,
    confirm: (_task, question) => confirmByPerson(question),
    summary: (key: SpecKey, step, task) =>
      task === undefined
        ? vscode.l10n.t('Write {0} of the spec "{1}"', specStepLabel(step), key.name)
        : vscode.l10n.t('Tick task {0} of the spec "{1}"', String(task.number), key.name),
    boundary: () => randomBytes(BOUNDARY_BYTES).toString('hex'),
    today: () => new Date().toISOString().slice(0, 10),
    changed: () => {
      view.refresh();
    },
  });
  later.service = service;
  const commands = new SpecCommands(service, files);
  const command = (id: string, step: (...args: unknown[]) => Promise<void>): vscode.Disposable =>
    vscode.commands.registerCommand(id, (...args: unknown[]) =>
      withFailureNotice(async () => {
        if (!vscode.workspace.isTrusted) {
          await vscode.window.showInformationMessage(
            vscode.l10n.t('Specs need a trusted workspace.'),
          );
          return;
        }
        await step(...args);
      }),
    );
  return [
    view,
    panelPagesFor(host.chatView).add('specs', () => specsPage(view)),
    command('clawAI.newSpec', () => commands.newSpec()),
    command('clawAI.newSpecFromIssue', () => commands.newSpecFromIssue()),
    command('clawAI.nextSpecStep', (item) => commands.nextStep(item)),
    command('clawAI.approveSpecStep', (item) => commands.approveStep(item)),
    command('clawAI.reviseSpecStep', (item) => commands.reviseStep(item)),
    command('clawAI.runSpecTask', (item) => commands.runTask(item)),
    command('clawAI.runAllSpecTasks', (item) => commands.runAll(item)),
    command('clawAI.confirmSpecTask', (item) => commands.confirmTask(item)),
    command('clawAI.openSpecFile', (item, line) => commands.openFile(item, line)),
    vscode.commands.registerCommand('clawAI.refreshSpecs', () => {
      view.refresh();
    }),
  ];
};
