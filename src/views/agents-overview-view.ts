import * as vscode from 'vscode';

import { agentsOverviewItems } from './agents-overview-items';
import { recordTreeProbe } from './tree-probe';

import type { AgentOverviewRow } from '../core/agents-overview.types';

/** Where the rows and the badge count come from; `AgentsOverviewSource` in the services. */
export interface AgentsOverviewViewSource {
  readonly rows: () => readonly AgentOverviewRow[];
  /** How many rows are waiting on the user right now. */
  readonly count: () => number;
  readonly subscribe: (listener: () => void) => () => void;
}

class AgentsOverviewTree implements vscode.TreeDataProvider<vscode.TreeItem>, vscode.Disposable {
  private readonly changeEmitter = new vscode.EventEmitter<vscode.TreeItem | undefined>();
  readonly onDidChangeTreeData = this.changeEmitter.event;

  constructor(private readonly source: AgentsOverviewViewSource) {}

  refresh(): void {
    this.changeEmitter.fire(undefined);
  }

  getTreeItem(element: vscode.TreeItem): vscode.TreeItem {
    return element;
  }

  getChildren(element?: vscode.TreeItem): vscode.TreeItem[] {
    return element === undefined ? agentsOverviewItems(this.source.rows()) : [];
  }

  dispose(): void {
    this.changeEmitter.dispose();
  }
}

/**
 * The agents-overview list, plus the badge that says something is waiting.
 *
 * Modeled on `AttentionView`: a view nobody opens cannot report a stalled
 * sub-agent or a schedule nobody noticed stopped running, so the badge is
 * what reaches a reader looking at a source file instead.
 */
export class AgentsOverviewView implements vscode.Disposable {
  private readonly view: vscode.TreeView<vscode.TreeItem>;
  private readonly tree: AgentsOverviewTree;
  private readonly unsubscribe: () => void;

  constructor(viewId: string, source: AgentsOverviewViewSource) {
    this.tree = new AgentsOverviewTree(source);
    recordTreeProbe(viewId, this.tree);
    this.view = vscode.window.createTreeView(viewId, { treeDataProvider: this.tree });
    this.unsubscribe = source.subscribe(() => {
      this.tree.refresh();
      this.syncBadge(source);
    });
    this.syncBadge(source);
  }

  private syncBadge(source: AgentsOverviewViewSource): void {
    const count = source.count();
    this.view.badge =
      count === 0 ? undefined : { value: count, tooltip: vscode.l10n.t('{0} need you', count) };
  }

  dispose(): void {
    this.unsubscribe();
    this.view.dispose();
    this.tree.dispose();
  }
}
