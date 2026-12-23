import * as vscode from 'vscode';
import { z } from 'zod';

import { zeroRetentionPosture } from '../../core/zero-retention-posture';
import { evaluateMemorySuggestion } from '../../sdk/project-memory-suggest';
import { userSetting } from '../feature-settings';
import { formatProjectNotes, useProjectMemorySource } from '../project-memory-context';
import { SUGGESTED_NOTE_REQUEST } from '../project-memory-context.constants';
import { ProjectMemoryNotes } from '../project-memory-notes';
import { ProjectMemoryRunWatch } from '../project-memory-run-watch';
import { offerProjectNote, showProjectNotes, writeProjectNote } from '../project-memory-ui';

import type { RegisterFeature } from '../feature-host.types';

function suggestionsOn(): boolean {
  return (
    vscode.workspace.isTrusted &&
    !zeroRetentionPosture.active() &&
    userSetting('projectMemorySuggestions', z.boolean(), true)
  );
}

/**
 * Project memory: short notes about one folder, saved only when the user
 * accepts the exact text, and put in front of later runs as user notes.
 */
export const registerProjectMemory: RegisterFeature = (host) => {
  const notes = new ProjectMemoryNotes(host.context.globalStorageUri.fsPath);
  const saved = (root: string): string =>
    vscode.workspace.isTrusted ? formatProjectNotes(notes.list(root)) : '';
  let offering = false;

  const suggest = (raw: string, root: string): void => {
    if (offering || !suggestionsOn()) return;
    const result = evaluateMemorySuggestion({
      text: raw,
      source: 'final-answer',
      zeroRetention: zeroRetentionPosture.active(),
    });
    if (!result.accepted) {
      host.logger.info('project note suggestion refused', { reason: result.reason });
      return;
    }
    const { text } = result;
    if (notes.list(root).some((note) => note.text === text)) return;
    offering = true;
    void offerProjectNote(notes, root, text)
      .catch((error: unknown) => {
        host.logger.error(`A project note could not be offered: ${String(error)}`);
      })
      .finally(() => {
        offering = false;
      });
  };

  const watch = new ProjectMemoryRunWatch({
    existing: (threadId) => host.state.snapshot.history.some((thread) => thread.id === threadId),
    suggest,
  });

  const inFolder = async (action: (root: string) => Promise<void>): Promise<void> => {
    const root = host.workspaceScope.selectedFolderPath();
    if (root === undefined || !vscode.workspace.isTrusted) {
      await vscode.window.showWarningMessage(
        vscode.l10n.t('Open and trust a workspace folder to use project notes.'),
      );
      return;
    }
    await action(root);
  };

  return [
    useProjectMemorySource({
      notes: saved,
      watch: (input, root) => {
        const listen = watch.begin(input, root);
        return {
          input: {
            ...input,
            onEvent: (event) => {
              input.onEvent(event);
              listen(event);
            },
          },
          preamble: () => {
            const ask = suggestionsOn() && watch.isClean(input.threadId);
            return [saved(root), ask ? SUGGESTED_NOTE_REQUEST : '']
              .filter((part) => part.length > 0)
              .join('\n\n');
          },
        };
      },
    }),
    {
      dispose: host.state.subscribe((snapshot) => {
        watch.generations(snapshot.generationQueue.active.map((request) => request.id));
      }),
    },
    vscode.commands.registerCommand('clawAI.showProjectNotes', () =>
      inFolder((root) => showProjectNotes(notes, root)),
    ),
    vscode.commands.registerCommand('clawAI.addProjectNote', () =>
      inFolder((root) => writeProjectNote(notes, root)),
    ),
  ];
};
