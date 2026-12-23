import * as vscode from 'vscode';

import { probeEvidence } from '../core/debug-probes';

import { DEBUG_DESCRIPTION_LIMIT } from './debug-mode.constants';

import type { ProbeEvidence } from '../core/debug-probes.types';
import type { VscodeTerminalTracker } from '../infrastructure/vscode-terminal-capture';
import type { DebugInput } from './debug-mode.types';

export async function askForBug(): Promise<DebugInput | undefined> {
  const typed = await vscode.window.showInputBox({
    title: vscode.l10n.t('Describe the bug'),
    prompt: vscode.l10n.t('What goes wrong, and what did you expect?'),
    ignoreFocusOut: true,
  });
  const description = typed?.trim().slice(0, DEBUG_DESCRIPTION_LIMIT) ?? '';
  if (description === '') return undefined;
  const picked = await vscode.window.showQuickPick(
    [
      {
        label: vscode.l10n.t('I reproduce it myself'),
        detail: vscode.l10n.t('The agent adds temporary log lines, then waits for you.'),
        reproduction: 'user' as const,
      },
      {
        label: vscode.l10n.t('The agent runs the failing test or command'),
        detail: vscode.l10n.t('Commands ask for approval as usual.'),
        reproduction: 'agent' as const,
      },
    ],
    { title: vscode.l10n.t('Who reproduces the bug?'), ignoreFocusOut: true },
  );
  return picked === undefined ? undefined : { description, reproduction: picked.reproduction };
}

/** Evidence, `'none'` when nothing was printed, or `undefined` when the user backed out. */
export async function askForEvidence(
  terminals: VscodeTerminalTracker | undefined,
  tag: string,
): Promise<ProbeEvidence | 'none' | undefined> {
  const terminal = vscode.window.activeTerminal;
  const capture = terminal === undefined ? undefined : terminals?.capture(terminal);
  const printed = probeEvidence(capture?.output ?? '', tag);
  const onlyMarked = vscode.l10n.t('Only the marked lines are sent, with secrets masked.');
  const picked = await vscode.window.showQuickPick(
    [
      ...(printed.found === 0
        ? []
        : [
            {
              label: vscode.l10n.t(
                'Last command in the active terminal (marked lines: {0})',
                String(printed.found),
              ),
              detail: onlyMarked,
              source: 'terminal' as const,
            },
          ]),
      { label: vscode.l10n.t('Text I copied'), detail: onlyMarked, source: 'clipboard' as const },
      { label: vscode.l10n.t('Nothing was printed'), source: 'none' as const },
    ],
    { title: vscode.l10n.t('Where is the output?'), ignoreFocusOut: true },
  );
  if (picked === undefined) return undefined;
  if (picked.source === 'none') return 'none';
  if (picked.source === 'terminal') return printed;
  // Read only now: the clipboard is not looked at before the user offers it.
  const copied = probeEvidence(await vscode.env.clipboard.readText(), tag);
  if (copied.found > 0) return copied;
  await vscode.window.showWarningMessage(
    vscode.l10n.t(
      'No marked line was found in that text. Reproduce the bug again, or copy the output first.',
    ),
  );
  return undefined;
}
