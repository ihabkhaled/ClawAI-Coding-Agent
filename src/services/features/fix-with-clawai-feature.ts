import * as vscode from 'vscode';

import { VscodeTerminalTracker } from '../../infrastructure/vscode-terminal-capture';
import { withFailureNotice } from '../command-failure-notice';
import { FixWithClawAiCodeActionsProvider } from '../fix-with-clawai-code-actions';
import { fixWithClawAi } from '../fix-with-clawai-command';
import {
  diagnosticInputFrom,
  failedOutputInputFrom,
  failedTestInputFrom,
} from '../fix-with-clawai-inputs';
import { openFixRun } from '../open-fix-run';

import type { FixRunRequest, FixWithClawAiInput } from '../../core/fix-with-clawai.types';
import type { FeatureHost, RegisterFeature } from '../feature-host.types';
import type { FailureOutput, RelativePathOf } from '../fix-with-clawai-inputs.types';

const workspaceTrusted = (): boolean => vscode.workspace.isTrusted;

function relativePathIn(host: FeatureHost): RelativePathOf {
  const scope = host.workspaceScope;
  return (uri) => (scope.owns(uri) ? scope.relativePath(uri) : undefined);
}

/** The last command of the active terminal; VS Code offers no way to read a selection there. */
function terminalFailure(
  host: FeatureHost,
  terminals: VscodeTerminalTracker,
): FailureOutput | undefined {
  const terminal = vscode.window.activeTerminal;
  const capture = terminal === undefined ? undefined : terminals.capture(terminal);
  if (terminal === undefined || capture === undefined) return undefined;
  const cwd = terminal.shellIntegration?.cwd;
  const folder = host.workspaceScope.selectedFolder().uri;
  return {
    text: capture.output,
    label: capture.command ?? capture.terminalName,
    roots: cwd === undefined ? [folder] : [cwd, folder],
  };
}

function selectedOutput(host: FeatureHost): FailureOutput | undefined {
  const { activeTextEditor, visibleTextEditors } = vscode.window;
  const editor = [activeTextEditor, ...visibleTextEditors].find(
    (candidate) => candidate?.document.uri.scheme === 'output' && !candidate.selection.isEmpty,
  );
  if (editor === undefined) return undefined;
  return {
    text: editor.document.getText(editor.selection),
    label: 'Selected output',
    roots: [host.workspaceScope.selectedFolder().uri],
  };
}

/** Runs one entry point; `nothing` is what the user is told when it found no problem to fix. */
async function fixFrom(
  host: FeatureHost,
  read: () => Promise<FixWithClawAiInput | undefined> | FixWithClawAiInput | undefined,
  nothing: string,
): Promise<void> {
  await withFailureNotice(async () => {
    // Before anything is read; `fixWithClawAi` and `openFixRun` check again before a run.
    if (!workspaceTrusted()) {
      await vscode.window.showInformationMessage(
        vscode.l10n.t('Fix with ClawAI needs a trusted workspace.'),
      );
      return;
    }
    const input = await read();
    if (input === undefined) {
      await vscode.window.showWarningMessage(nothing);
      return;
    }
    const openRun = (request: FixRunRequest): Promise<void> => openFixRun(host, request);
    await fixWithClawAi({ workspaceTrusted, openRun }, input);
  });
}

async function fixPrinted(
  host: FeatureHost,
  output: () => FailureOutput | undefined,
  nothing: string,
): Promise<void> {
  await fixFrom(
    host,
    async () => {
      const printed = output();
      if (printed === undefined) return undefined;
      return failedOutputInputFrom(printed, relativePathIn(host));
    },
    nothing,
  );
}

/**
 * "Fix with ClawAI": a quick fix on every problem, an action on a failed test
 * in the Testing view, and one on a failure printed in a terminal or an output
 * channel. All of them end in `openFixRun`, an ordinary run with the ordinary
 * approvals.
 */
export const registerFixWithClawai: RegisterFeature = (host) => {
  const relativePath = relativePathIn(host);
  const terminals = new VscodeTerminalTracker();
  return [
    terminals,
    vscode.languages.registerCodeActionsProvider(
      '*',
      new FixWithClawAiCodeActionsProvider({ workspaceTrusted, relativePath }),
      { providedCodeActionKinds: FixWithClawAiCodeActionsProvider.providedCodeActionKinds },
    ),
    vscode.commands.registerCommand('clawAI.fixDiagnostic', (input?: unknown) =>
      fixFrom(
        host,
        () => diagnosticInputFrom(input),
        vscode.l10n.t('Use the quick fix on a problem to fix it with ClawAI.'),
      ),
    ),
    vscode.commands.registerCommand('clawAI.fixFailedTest', (failure?: unknown) =>
      fixFrom(
        host,
        () => failedTestInputFrom(failure, relativePath),
        vscode.l10n.t('This test failure does not point at a file in the selected folder.'),
      ),
    ),
    vscode.commands.registerCommand('clawAI.fixTerminalFailure', () =>
      fixPrinted(
        host,
        () => terminalFailure(host, terminals),
        vscode.l10n.t(
          'No failure that names a file in the selected folder was found in the last command of this terminal. Shell integration must be active for ClawAI to read it.',
        ),
      ),
    ),
    vscode.commands.registerCommand('clawAI.fixSelectedOutput', () =>
      fixPrinted(
        host,
        () => selectedOutput(host),
        vscode.l10n.t(
          'Select output text that names a file in the selected folder, then try again.',
        ),
      ),
    ),
  ];
};
