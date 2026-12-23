import * as vscode from 'vscode';

import { followedLines } from '../core/followed-file';
import { mayFollowFile } from '../infrastructure/followed-file-guard';

import { FollowAgentTracker } from './follow-agent-tracker';

import type { FollowedFile } from '../core/followed-file.types';
import type { FollowAgentPorts } from './follow-agent-service.types';

/** At most two files a second; between them only the newest is kept. */
export const FOLLOW_INTERVAL_MS = 500;

/**
 * Shows each file the agent reads or changes, in a preview tab, without taking
 * the focus. It stops for the rest of the run as soon as the user works in an
 * editor themselves.
 */
export class FollowAgentService implements vscode.Disposable {
  private readonly tracker = new FollowAgentTracker();
  private readonly status = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 0);
  private readonly subscriptions: readonly { dispose(): unknown }[];
  /** Tabs this service opened, so their events are not taken for the user's. */
  private own: readonly string[] = [];
  private pausedRun: string | undefined;
  private pending: FollowedFile | undefined;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private opening = false;
  private openedAt = 0;

  constructor(private readonly ports: FollowAgentPorts) {
    this.status.command = 'clawAI.followAgent.toggle';
    this.subscriptions = [
      {
        dispose: ports.state.subscribe(() => {
          this.refresh();
        }),
      },
      vscode.window.onDidChangeTextEditorSelection((event) => {
        this.selectionChanged(event);
      }),
      vscode.window.onDidChangeActiveTextEditor((editor) => {
        this.activeEditorChanged(editor);
      }),
    ];
  }

  dispose(): void {
    for (const subscription of this.subscriptions) subscription.dispose();
    this.clear();
    this.status.dispose();
  }

  /** Reads the run and the setting again. */
  refresh(): void {
    this.showStatus();
    if (!this.following()) {
      this.clear();
      return;
    }
    const file = this.tracker.next(this.ports.state.snapshot.runtime);
    if (file === undefined) return;
    this.pending = file;
    this.schedule();
  }

  paused(): boolean {
    return this.ports.enabled() && this.pausedRun !== undefined && this.pausedRun === this.run();
  }

  resume(): void {
    this.pausedRun = undefined;
    this.refresh();
  }

  private pause(): void {
    this.pausedRun = this.run();
    this.clear();
    this.showStatus();
  }

  /** The active run while it is running. */
  private run(): string | undefined {
    const { activeRunId, runs } = this.ports.state.snapshot.runtime;
    if (activeRunId === undefined) return undefined;
    return runs[activeRunId]?.status === 'running' ? activeRunId : undefined;
  }

  private following(): boolean {
    const run = this.run();
    return (
      run !== undefined &&
      run !== this.pausedRun &&
      vscode.workspace.isTrusted &&
      this.ports.enabled()
    );
  }

  private clear(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.pending = undefined;
  }

  private schedule(): void {
    if (this.pending === undefined || this.timer !== undefined || this.opening) return;
    const wait = Math.max(0, this.openedAt + FOLLOW_INTERVAL_MS - Date.now());
    this.timer = setTimeout(() => {
      void this.openPending();
    }, wait);
  }

  private async openPending(): Promise<void> {
    const file = this.pending;
    this.clear();
    if (file === undefined) return;
    this.opening = true;
    this.openedAt = Date.now();
    try {
      await this.open(file);
    } catch (error: unknown) {
      this.ports.log(`A followed file could not be shown: ${String(error)}`);
    } finally {
      this.opening = false;
    }
    this.schedule();
  }

  private async open(file: FollowedFile): Promise<void> {
    const root = this.ports.rootUri(file.rootKey);
    const uri = vscode.Uri.joinPath(root, file.path);
    // A root can also be an approved output folder, which is not the workspace.
    const folder = vscode.workspace.getWorkspaceFolder(uri);
    if (uri.scheme !== 'file' || folder === undefined) return;
    if (!(await mayFollowFile(folder.uri.fsPath, uri.fsPath))) return;
    const document = await vscode.workspace.openTextDocument(uri);
    // Asked again: the user may have clicked into an editor in the meantime.
    if (!this.following()) return;
    this.own = [...this.own.slice(-1), document.uri.toString()];
    const editor = await vscode.window.showTextDocument(document, {
      preserveFocus: true,
      preview: true,
      viewColumn: this.column(),
    });
    const lines = followedLines(document.getText(), file);
    if (lines === undefined) return;
    // A bare cursor, never a selection: typing over a selection would delete it.
    const start = new vscode.Position(lines.start, 0);
    editor.selection = new vscode.Selection(start, start);
    editor.revealRange(
      new vscode.Range(start, new vscode.Position(lines.end, 0)),
      vscode.TextEditorRevealType.InCenterIfOutsideViewport,
    );
  }

  /** Beside an open editor, so a chat that lives in an editor tab is not covered. */
  private column(): vscode.ViewColumn {
    const open = vscode.window.visibleTextEditors.find(
      ({ viewColumn }) => viewColumn !== undefined,
    )?.viewColumn;
    if (open !== undefined) return open;
    const { activeTab } = vscode.window.tabGroups.activeTabGroup;
    return activeTab?.input instanceof vscode.TabInputWebview
      ? vscode.ViewColumn.Beside
      : vscode.ViewColumn.Active;
  }

  /** A click or a key press in a real editor. Output and input boxes have no column. */
  private selectionChanged(event: vscode.TextEditorSelectionChangeEvent): void {
    const byHand =
      event.kind === vscode.TextEditorSelectionChangeKind.Mouse ||
      event.kind === vscode.TextEditorSelectionChangeKind.Keyboard;
    if (byHand && event.textEditor.viewColumn !== undefined && this.following()) this.pause();
  }

  /** Another workspace file came to the front, and not through this service. */
  private activeEditorChanged(editor: vscode.TextEditor | undefined): void {
    if (editor?.viewColumn === undefined) return;
    const { uri } = editor.document;
    if (vscode.workspace.getWorkspaceFolder(uri) === undefined) return;
    if (!this.own.includes(uri.toString()) && this.following()) this.pause();
  }

  private showStatus(): void {
    if (this.paused()) {
      this.status.text = `$(eye-closed) ${vscode.l10n.t('Following paused')}`;
      this.status.tooltip = vscode.l10n.t('You are working in the editor. Click to follow again.');
      this.status.show();
      return;
    }
    if (!this.following()) {
      this.status.hide();
      return;
    }
    this.status.text = `$(eye) ${vscode.l10n.t('Following the agent')}`;
    this.status.tooltip = vscode.l10n.t('Click to stop following the agent.');
    this.status.show();
  }
}
