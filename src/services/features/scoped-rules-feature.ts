import * as vscode from 'vscode';
import { z } from 'zod';

import { advertisedWorkspaceRootKey, workspaceFolderKey } from '../../core/workspace-scope';
import { ScopedRulesRun, explainScopedRules } from '../../sdk/scoped-rules-run';
import { userSetting } from '../feature-settings';
import { useScopedRulesSource } from '../scoped-rules-context';
import { showScopedRules } from '../scoped-rules-ui';

import type { ScopedRuleOptions } from '../../sdk/scoped-rules.types';
import type { FeatureHost, RegisterFeature } from '../feature-host.types';

const DISABLED_KEY = 'clawAI.scopedRules.disabled';
const MAX_DISABLED = 500;
const modeSchema = z.enum(['all', 'clawai', 'off']);
const disabledSchema = z.array(z.string());

/** Both names a tool call may give the folder at `root`. */
function rootKeysOf(root: string): ReadonlySet<string> {
  const folders = vscode.workspace.workspaceFolders ?? [];
  return new Set(
    folders.flatMap((folder, index) =>
      folder.uri.fsPath === root
        ? [advertisedWorkspaceRootKey(index), workspaceFolderKey(folder.uri.toString())]
        : [],
    ),
  );
}

/** Workspace-relative paths of these editors; a file of another folder is left out. */
function filesOf(host: FeatureHost, editors: readonly (vscode.TextEditor | undefined)[]): string[] {
  return editors.flatMap((editor) =>
    editor !== undefined && host.workspaceScope.owns(editor.document.uri)
      ? [host.workspaceScope.relativePath(editor.document.uri)]
      : [],
  );
}

/**
 * Rules for some files only: loads rule files, ClawAI's own and other agents',
 * when a file they are for is mentioned, visible, read or edited, and shows
 * which of them apply to the current file.
 */
export const registerScopedRules: RegisterFeature = (host) => {
  const memory = host.context.workspaceState;
  const disabled = (): ReadonlySet<string> => {
    const parsed = disabledSchema.safeParse(memory.get(DISABLED_KEY));
    return new Set(parsed.success ? parsed.data : []);
  };

  const setDisabled = (path: string, off: boolean): Thenable<void> => {
    const others = [...disabled()].filter((entry) => entry !== path);
    return memory.update(DISABLED_KEY, off ? [...others, path].slice(-MAX_DISABLED) : others);
  };

  /** Nothing when the user switched the rules off or does not trust the folder. */
  const options = (root: string): ScopedRuleOptions | undefined => {
    const mode = userSetting('scopedRules', modeSchema, 'all');
    if (mode === 'off' || !vscode.workspace.isTrusted) return undefined;
    // Someone who does not want CLAUDE.md or AGENTS.md read does not want them from a subfolder.
    const own = mode === 'clawai' || host.configuration.read().loadKnowledge === false;
    return {
      sources: own ? 'clawai' : 'all',
      disabled: disabled(),
      rootKeys: rootKeysOf(root),
    };
  };

  const show = async (): Promise<void> => {
    const root = host.workspaceScope.selectedFolderPath();
    if (root === undefined || !vscode.workspace.isTrusted) {
      await vscode.window.showWarningMessage(
        vscode.l10n.t('Open and trust a workspace folder to see its rules.'),
      );
      return;
    }
    const chosen = options(root);
    if (chosen === undefined) {
      await vscode.window.showInformationMessage(
        vscode.l10n.t('Rule files are turned off in your ClawAI settings.'),
      );
      return;
    }
    const files = filesOf(host, [vscode.window.activeTextEditor]);
    await showScopedRules({
      folder: host.workspaceScope.selectedFolder().uri,
      file: files[0],
      selection: explainScopedRules(root, files, chosen),
      setDisabled,
    });
  };

  return [
    useScopedRulesSource({
      start: (root) => {
        const chosen = options(root);
        if (chosen === undefined) return undefined;
        const { activeTextEditor, visibleTextEditors } = vscode.window;
        return {
          rules: new ScopedRulesRun(root, chosen),
          openFiles: filesOf(host, [activeTextEditor, ...visibleTextEditors]),
        };
      },
    }),
    vscode.commands.registerCommand('clawAI.showRulesInUse', show),
  ];
};
