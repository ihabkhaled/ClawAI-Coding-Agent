import type { PanelPageCommand, PanelPageRow } from '../../core/panel-page.types';
import type * as vscode from 'vscode';

/** What a tree row already says, so a page and its view never disagree. */
export function treeRow(item: vscode.TreeItem, indent = 0): PanelPageRow {
  const label = typeof item.label === 'string' ? item.label : (item.label?.label ?? '');
  const open: PanelPageCommand | undefined =
    item.command === undefined
      ? undefined
      : { command: item.command.command, args: item.command.arguments ?? [], leaves: true };
  return {
    title: label,
    detail: typeof item.description === 'string' ? item.description : undefined,
    indent,
    open,
  };
}
