import * as vscode from 'vscode';

import { resolvePlacementColumn } from '../core/panel-placement';

/** The remembered column while it still exists, otherwise the active one. */
export function placementColumn(saved: number | undefined): vscode.ViewColumn {
  const columns = vscode.window.tabGroups.all.map((group) => group.viewColumn);
  const remembered = resolvePlacementColumn(saved, columns);
  const { One, Two, Three, Four, Five, Six, Seven, Eight, Nine, Active } = vscode.ViewColumn;
  // Only a concrete column can be remembered, so map the number to its enum member.
  return (
    [One, Two, Three, Four, Five, Six, Seven, Eight, Nine].find(
      (column) => column === remembered,
    ) ?? Active
  );
}
