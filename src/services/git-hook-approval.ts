import * as vscode from 'vscode';

import { useGitProgramBaselines } from '../infrastructure/git-program-baseline';

const PREFIX = 'clawAI.gitProgramBaseline:';

/** A modal question. Closing it is a no. */
async function askToRun(changed: readonly string[]): Promise<boolean> {
  const run = vscode.l10n.t('Run them');
  const chosen = await vscode.window.showWarningMessage(
    vscode.l10n.t(
      "Git hooks, files they run or settings changed since the agent's commands started: {0}. Run them on this computer?",
      changed.join(', '),
    ),
    { modal: true },
    run,
  );
  return chosen === run;
}

/** Baselines live in the editor's own storage, which a sandboxed command cannot write. */
export function useEditorGitProgramBaselines(
  state: vscode.Memento,
  /** True while Bypass permissions is in force. */
  bypass: () => boolean = () => false,
): void {
  useGitProgramBaselines(
    {
      get: (key) => state.get<Readonly<Record<string, string>>>(`${PREFIX}${key}`),
      set: (key, entries) => {
        void state.update(`${PREFIX}${key}`, entries);
      },
    },
    askToRun,
    bypass,
  );
}
