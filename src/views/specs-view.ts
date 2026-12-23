import * as vscode from 'vscode';

import { SPEC_STEPS } from '../core/spec-document.constants';
import { specStateLabel, specStepLabel } from '../services/spec-messages';

import { recordTreeProbe } from './tree-probe';

import type { SpecStep, SpecStepState } from '../core/spec-document.types';
import type { SpecTask } from '../core/spec-tasks.types';
import type { SpecKey, SpecOverview, UnreadableSpec } from '../services/spec-service.types';

export const SPECS_VIEW_ID = 'clawAI.specs';

type SpecRow = SpecOverview | UnreadableSpec;

const STATE_ICONS: Readonly<Record<SpecStepState, string>> = {
  approved: 'pass',
  draft: 'edit',
  missing: 'circle-large-outline',
  outdated: 'warning',
};

/** A row of the Specs view, and what a command run on it acts on. */
export class SpecTreeItem extends vscode.TreeItem {
  constructor(
    label: string,
    readonly key: SpecKey,
    readonly target: { readonly step?: SpecStep; readonly task?: number } = {},
    readonly children: readonly SpecTreeItem[] = [],
  ) {
    super(
      label,
      children.length === 0
        ? vscode.TreeItemCollapsibleState.None
        : vscode.TreeItemCollapsibleState.Expanded,
    );
  }
}

function opens(item: SpecTreeItem, line?: number): void {
  item.command = {
    command: 'clawAI.openSpecFile',
    title: vscode.l10n.t('Open'),
    arguments: [item, line],
  };
}

function taskItem(key: SpecKey, task: SpecTask): SpecTreeItem {
  const item = new SpecTreeItem(task.title, key, { step: 'tasks', task: task.number });
  item.iconPath = new vscode.ThemeIcon(task.done ? 'pass-filled' : 'circle-large-outline');
  item.contextValue = task.done ? 'clawAI.spec.task.done' : 'clawAI.spec.task.open';
  if (task.done) item.description = task.doneNote ?? vscode.l10n.t('ticked by hand');
  // Plain text: the title and details come from a file of the repository.
  item.tooltip = [task.title, task.details].filter((part) => part !== '').join('\n');
  opens(item, task.startLine);
  return item;
}

function stepItem(row: SpecOverview, step: SpecStep): SpecTreeItem {
  const tasks = step === 'tasks' ? row.tasks : [];
  const children = tasks.map((task) => taskItem(row.key, task));
  const item = new SpecTreeItem(specStepLabel(step), row.key, { step }, children);
  const state = row.states[step];
  item.description = specStateLabel(state);
  item.iconPath = new vscode.ThemeIcon(STATE_ICONS[state]);
  item.contextValue = 'clawAI.spec.step';
  if (state !== 'missing') opens(item);
  return item;
}

function specItem(row: SpecRow): SpecTreeItem {
  if ('unreadable' in row) {
    const item = new SpecTreeItem(row.key.name, row.key);
    item.description = vscode.l10n.t('Cannot be read');
    item.iconPath = new vscode.ThemeIcon('error');
    return item;
  }
  const children = SPEC_STEPS.map((step) => stepItem(row, step));
  const item = new SpecTreeItem(row.key.name, row.key, {}, children);
  item.contextValue = 'clawAI.spec';
  item.iconPath = new vscode.ThemeIcon('checklist');
  if (row.tasks.length > 0) {
    item.description = vscode.l10n.t(
      '{0} of {1} tasks done',
      String(row.tasks.filter(({ done }) => done).length),
      String(row.tasks.length),
    );
  }
  return item;
}

/** Every spec of the selected folder, its three files and its tasks. Empty until the first one. */
export class SpecsView implements vscode.TreeDataProvider<SpecTreeItem>, vscode.Disposable {
  private readonly changeEmitter = new vscode.EventEmitter<undefined>();
  readonly onDidChangeTreeData = this.changeEmitter.event;
  private readonly registration: vscode.Disposable;

  constructor(private readonly rows: () => Promise<readonly SpecRow[]>) {
    recordTreeProbe(SPECS_VIEW_ID, this);
    this.registration = vscode.window.registerTreeDataProvider(SPECS_VIEW_ID, this);
  }

  refresh(): void {
    this.changeEmitter.fire(undefined);
  }

  getTreeItem(element: SpecTreeItem): vscode.TreeItem {
    return element;
  }

  async getChildren(element?: SpecTreeItem): Promise<SpecTreeItem[]> {
    return element === undefined ? (await this.rows()).map(specItem) : [...element.children];
  }

  dispose(): void {
    this.registration.dispose();
    this.changeEmitter.dispose();
  }
}
