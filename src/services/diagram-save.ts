import * as vscode from 'vscode';

import { DIAGRAM_FORMATS, diagramFormatOfPath } from '../core/diagrams/diagram-export';
import { renderGraph } from '../core/diagrams/diagram-request';
import { isSafeRelativeWorkspacePath, normalizeWorkspacePath } from '../core/workspace-path-policy';

import type { DiagramFormat } from '../core/diagrams/diagram-export.types';
import type { DiagramGraph } from '../core/diagrams/diagram-model.types';
import type { FeatureHost } from './feature-host.types';

async function pickFormat(): Promise<DiagramFormat | undefined> {
  const picked = await vscode.window.showQuickPick(
    DIAGRAM_FORMATS.map((format) => ({
      label: format.name,
      description: format.extensions[0],
      format,
    })),
    { placeHolder: vscode.l10n.t('Which tool should open the diagram?') },
  );
  return picked?.format;
}

function pathProblem(path: string, format: DiagramFormat): string | undefined {
  if (!isSafeRelativeWorkspacePath(path)) {
    return vscode.l10n.t('Use a file path inside the workspace folder.');
  }
  return diagramFormatOfPath(path) === format
    ? undefined
    : vscode.l10n.t('The file name must end in {0}.', format.extensions.join(', '));
}

async function pickPath(baseName: string, format: DiagramFormat): Promise<string | undefined> {
  const path = await vscode.window.showInputBox({
    title: vscode.l10n.t('Save the diagram in the workspace as'),
    value: `${baseName}${format.extensions[0]}`,
    validateInput: (value) => pathProblem(value.trim(), format),
  });
  return path === undefined ? undefined : normalizeWorkspacePath(path.trim());
}

/**
 * Asks for the tool and the file name, then writes one new file through the reviewed edit path.
 * An existing file is never replaced: that path refuses to create over one.
 */
export async function saveDiagram(
  host: FeatureHost,
  graph: DiagramGraph,
  baseName: string,
): Promise<void> {
  const format = await pickFormat();
  if (format === undefined) return;
  const path = await pickPath(baseName, format);
  if (path === undefined) return;
  const { content } = renderGraph(graph, format);
  const folder = host.workspaceScope.selectedFolder().uri;
  const { applied } = await host.safeEdits.previewAndApply({
    summary: vscode.l10n.t('Save a diagram as {0}', path),
    files: [{ path, operation: 'create', content }],
  });
  if (!applied) {
    void vscode.window.showInformationMessage(vscode.l10n.t('The diagram was not saved.'));
    return;
  }
  const open = vscode.l10n.t('Open file');
  const answer = await vscode.window.showInformationMessage(
    vscode.l10n.t('Diagram saved as {0}.', path),
    open,
  );
  if (answer === open) {
    await vscode.commands.executeCommand('vscode.open', vscode.Uri.joinPath(folder, path));
  }
}
