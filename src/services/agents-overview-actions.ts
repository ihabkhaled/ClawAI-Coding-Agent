import * as vscode from 'vscode';
import { z } from 'zod';

import { FOCUS_CHAT_VIEW_COMMAND } from '../core/panel-placement.constants';

import type { AgentOverviewAction, AgentOverviewRow } from '../core/agents-overview.types';
import type { AgentsOverviewActionDependencies } from './agents-overview-actions.types';

const REQUEST_PREFIX = 'request:';
const RUN_PREFIX = 'run:';

/** A click passes the row id; a row button passes the tree item that carries it. */
const rowTargetSchema = z.union([
  z.string().min(1).max(500),
  z.object({ id: z.string().min(1).max(500) }).transform(({ id }) => id),
]);

function sourceId(row: AgentOverviewRow): string {
  return row.id.slice(row.kind.length + 1);
}

/**
 * Open, Stop and Approve for one row.
 *
 * The row is looked up again in the live list before anything happens, so a
 * click on a row that has just finished does nothing but say so.
 */
export class AgentsOverviewActions {
  constructor(private readonly dependencies: AgentsOverviewActionDependencies) {}

  readonly open = (target: unknown): Promise<void> =>
    this.withRow(target, 'open', (row) => this.openRow(row));

  readonly stop = (target: unknown): Promise<void> =>
    this.withRow(target, 'stop', (row) => this.stopRow(row));

  /**
   * Shows the approval card in the chat view and nothing else. Answering stays
   * on that card, where the whole effect is written out.
   */
  readonly approve = (target: unknown): Promise<void> =>
    this.withRow(target, 'approve', () => this.focusChat());

  private async withRow(
    target: unknown,
    action: AgentOverviewAction,
    act: (row: AgentOverviewRow) => Promise<void>,
  ): Promise<void> {
    const id = rowTargetSchema.safeParse(target);
    const row = id.success
      ? this.dependencies.source.rows().find((entry) => entry.id === id.data)
      : undefined;
    if (row?.actions.includes(action) !== true) {
      void vscode.window.showInformationMessage(
        vscode.l10n.t('This item is no longer in the list, so nothing was done.'),
      );
      return;
    }
    try {
      await act(row);
    } catch (error: unknown) {
      void vscode.window.showErrorMessage(
        vscode.l10n.t(
          'That did not work for "{0}": {1}',
          row.title,
          error instanceof Error ? error.message : String(error),
        ),
      );
    }
  }

  private async focusChat(): Promise<void> {
    await vscode.commands.executeCommand(FOCUS_CHAT_VIEW_COMMAND);
  }

  private async openRow(row: AgentOverviewRow): Promise<void> {
    if (row.kind === 'background-process') this.openProcess(row);
    else if (row.kind === 'scheduled-run') await this.openSchedule(row);
    else await this.focusChat();
  }

  private async stopRow(row: AgentOverviewRow): Promise<void> {
    if (row.kind === 'chat') await this.stopChat(sourceId(row));
    else if (row.kind === 'sub-agent') this.dependencies.studio.subAgents.cancel(sourceId(row));
    else if (row.kind === 'background-process') {
      await this.dependencies.studio.processes.terminate(this.receiptOf(row));
    } else await this.stopSchedule(row);
  }

  private async stopChat(id: string): Promise<void> {
    if (id.startsWith(REQUEST_PREFIX)) {
      await this.dependencies.coordinator.cancel(id.slice(REQUEST_PREFIX.length));
      return;
    }
    if (!id.startsWith(RUN_PREFIX)) return;
    await this.dependencies.studio.cancel();
    this.dependencies.source.forgetResumedRun(id.slice(RUN_PREFIX.length));
  }

  private receiptOf(row: AgentOverviewRow) {
    const found = this.dependencies.studio.processes
      .list()
      .find(({ receipt }) => receipt.sessionId === sourceId(row));
    if (found === undefined) throw new Error(vscode.l10n.t('The process has already ended.'));
    return found.receipt;
  }

  private openProcess(row: AgentOverviewRow): void {
    if (this.dependencies.studio.processes.reveal(this.receiptOf(row))) return;
    void vscode.window.showInformationMessage(
      vscode.l10n.t('The terminal of "{0}" was closed. The process is still running.', row.title),
    );
  }

  private async openSchedule(row: AgentOverviewRow): Promise<void> {
    const task = this.dependencies.studio.schedules
      .list()
      .find((entry) => entry.id === sourceId(row));
    if (task === undefined) return;
    await vscode.window.showInformationMessage(row.title, {
      modal: true,
      detail: [
        vscode.l10n.t('Next run: {0}', new Date(task.nextRunAt).toLocaleString()),
        vscode.l10n.t('Runs so far: {0} of {1}', task.runs, task.maxRuns),
        task.prompt,
      ].join('\n'),
    });
  }

  /** Stopping a schedule deletes it, which cannot be undone, so it asks first. */
  private async stopSchedule(row: AgentOverviewRow): Promise<void> {
    const remove = vscode.l10n.t('Delete');
    const answer = await vscode.window.showWarningMessage(
      vscode.l10n.t('Delete the scheduled run "{0}"? It will not run again.', row.title),
      { modal: true },
      remove,
    );
    if (answer === remove) await this.dependencies.studio.schedules.remove(sourceId(row));
  }
}
