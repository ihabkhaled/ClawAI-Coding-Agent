import * as vscode from 'vscode';

/**
 * Where the badge count comes from.
 *
 * A dedicated port rather than `ExtensionState` directly: this wave builds
 * every item as new files only (`docs/plans/2026-12-05-feature-backlog.md`
 * item 11), so `src/core/extension-state.ts` cannot grow an
 * agents-overview slice yet. A later wave adapts the real sub-agent,
 * process and schedule sources into this shape and registers the view in
 * `extension.ts` (item 11's `wiringNeeded`).
 */
export interface AgentsOverviewBadgeSource {
  /** How many rows are waiting on the user right now. */
  readonly count: () => number;
  readonly subscribe: (listener: () => void) => () => void;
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
  private readonly unsubscribe: () => void;

  constructor(
    viewId: string,
    provider: vscode.TreeDataProvider<vscode.TreeItem>,
    badge: AgentsOverviewBadgeSource,
  ) {
    this.view = vscode.window.createTreeView(viewId, { treeDataProvider: provider });
    this.unsubscribe = badge.subscribe(() => {
      this.syncBadge(badge);
    });
    this.syncBadge(badge);
  }

  private syncBadge(badge: AgentsOverviewBadgeSource): void {
    const count = badge.count();
    this.view.badge =
      count === 0 ? undefined : { value: count, tooltip: vscode.l10n.t('{0} need you', count) };
  }

  dispose(): void {
    this.unsubscribe();
    this.view.dispose();
  }
}
