import { homedir } from 'node:os';
import { join } from 'node:path';

import * as vscode from 'vscode';

import { convertImportFiles } from '../../core/agent-import/agent-import-convert';
import { IMPORT_PREVIEW_CHARACTERS } from '../../core/agent-import/agent-import.constants';
import { applyImport, planImport, undoImport } from '../../infrastructure/agent-import-apply';
import { readImportSources } from '../../infrastructure/agent-import-files';
import { withFailureNotice } from '../command-failure-notice';

import type {
  ImportClashChoice,
  ImportNoteCode,
  ImportPlanItem,
  ImportScan,
} from '../../core/agent-import/agent-import.types';
import type { ImportApplyRoots } from '../../infrastructure/agent-import-files';
import type { FeatureHost, RegisterFeature } from '../feature-host.types';

interface ImportPick extends vscode.QuickPickItem {
  readonly plan?: ImportPlanItem;
}

const IMPORT_COMMAND = 'clawAI.importFromOtherAgents';
const UNDO_COMMAND = 'clawAI.undoImportFromOtherAgents';

function noteText(note: ImportNoteCode): string {
  return note === 'permissions-dropped'
    ? vscode.l10n.t('Not copied: tool permissions and tool allow-lists.')
    : vscode.l10n.t('Not copied: secret values. Add the token with the MCP token command.');
}

function pickFor(item: ImportPlanItem): ImportPick {
  const { candidate } = item;
  const flat = candidate.preview.replaceAll(/\s+/gu, ' ').slice(0, IMPORT_PREVIEW_CHARACTERS / 2);
  const parts = [
    flat,
    ...candidate.notes.map(noteText),
    ...(item.clash
      ? [vscode.l10n.t('Already exists here: the same name is in {0}.', candidate.target)]
      : []),
  ];
  return {
    label: candidate.name,
    description: vscode.l10n.t('From {0} to {1}', candidate.from, candidate.target),
    detail: parts.join('  |  '),
    plan: item,
  };
}

function separator(label: string): ImportPick {
  return { label, kind: vscode.QuickPickItemKind.Separator };
}

function picksFor(plan: readonly ImportPlanItem[], scan: ImportScan): readonly ImportPick[] {
  const picks: ImportPick[] = plan.map(pickFor);
  if (scan.hookFiles.length > 0) {
    picks.push(
      separator(
        vscode.l10n.t('Not imported, review by hand: hooks in {0}.', scan.hookFiles.join(', ')),
      ),
    );
  }
  if (scan.skipped.length > 0) {
    picks.push(
      separator(
        vscode.l10n.t(
          'Not imported (invalid, unsupported, runs shell commands or holds a secret): {0}',
          scan.skipped.map((entry) => entry.from).join(', '),
        ),
      ),
    );
  }
  return picks;
}

async function askClash(): Promise<ImportClashChoice | undefined> {
  const rename = vscode.l10n.t('Keep both (new ones get "-imported")');
  const skip = vscode.l10n.t('Skip the existing ones');
  const picked = await vscode.window.showQuickPick([rename, skip], {
    placeHolder: vscode.l10n.t('Some chosen items already exist. Keep both or skip those?'),
  });
  if (picked === undefined) return undefined;
  return picked === rename ? 'rename' : 'skip';
}

function rootsFor(host: FeatureHost): ImportApplyRoots | undefined {
  const projectRoot = host.workspaceScope.selectedFolderPath();
  if (projectRoot === undefined || !vscode.workspace.isTrusted) return undefined;
  return {
    projectRoot,
    homeRoot: homedir(),
    userSkillsDir: join(host.context.globalStorageUri.fsPath, 'skills'),
    // Kept in the extension's own storage, never in the repository, so a cloned receipt is never trusted.
    receiptDir: join(host.context.globalStorageUri.fsPath, 'import-receipts'),
  };
}

async function runImport(host: FeatureHost): Promise<void> {
  const roots = rootsFor(host);
  if (roots === undefined) {
    await vscode.window.showInformationMessage(
      vscode.l10n.t('Open a trusted folder to import from other coding agents.'),
    );
    return;
  }
  const scan = convertImportFiles(await readImportSources(roots));
  if (scan.candidates.length === 0 && scan.hookFiles.length === 0) {
    await vscode.window.showInformationMessage(
      vscode.l10n.t(
        'Nothing to import from other coding agents was found in this project or your home folder.',
      ),
    );
    return;
  }
  const plan = await planImport(scan.candidates, roots);
  const picked = await vscode.window.showQuickPick(picksFor(plan, scan), {
    canPickMany: true,
    title: vscode.l10n.t('Import from other coding agents'),
    placeHolder: vscode.l10n.t('Tick what to import. Nothing is copied before you press OK.'),
    matchOnDetail: true,
  });
  const chosen = (picked ?? []).flatMap((pick) => (pick.plan === undefined ? [] : [pick.plan]));
  if (chosen.length === 0) return;
  const choice = chosen.some((item) => item.clash) ? await askClash() : 'skip';
  if (choice === undefined) return;
  const outcome = await applyImport(chosen, choice, roots);
  host.logger.info(
    `Import from other agents: ${String(outcome.written)} written, ${String(outcome.skipped)} skipped.`,
  );
  await vscode.window.showInformationMessage(
    outcome.written === 0
      ? vscode.l10n.t('Nothing was imported.')
      : vscode.l10n.t(
          'Imported {0} items. "Undo Import From Other Agents" takes them back.',
          String(outcome.written),
        ),
  );
}

async function runUndo(host: FeatureHost): Promise<void> {
  const roots = rootsFor(host);
  const outcome = roots === undefined ? undefined : await undoImport(roots);
  await vscode.window.showInformationMessage(
    outcome === undefined || outcome.removed + outcome.kept === 0
      ? vscode.l10n.t('Nothing to undo.')
      : vscode.l10n.t(
          'Undone: {0} removed, {1} kept because they changed since.',
          String(outcome.removed),
          String(outcome.kept),
        ),
  );
}

/** Logs the failure and tells the person, so a locked or read-only folder is not silent. */
function guarded(host: FeatureHost, run: () => Promise<void>): Promise<void> {
  return withFailureNotice(async () => {
    try {
      await run();
    } catch (error: unknown) {
      host.logger.error(`Import from other agents failed: ${String(error)}`);
      throw error;
    }
  });
}

/**
 * One command that finds what another coding agent left in this project and in
 * the home folder, shows it as a checklist, and imports only what is ticked.
 * Nothing is overwritten, no secret value or permission is copied, hooks are
 * only listed, and a second command undoes the last imports.
 */
export const registerImportSettings: RegisterFeature = (host) => [
  vscode.commands.registerCommand(IMPORT_COMMAND, () => guarded(host, () => runImport(host))),
  vscode.commands.registerCommand(UNDO_COMMAND, () => guarded(host, () => runUndo(host))),
];
