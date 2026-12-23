import * as vscode from 'vscode';
import { z } from 'zod';

import { ignoreFilePatterns } from '../../core/editor-readers-exclusion';
import { workspaceFolderKey } from '../../core/workspace-scope';
import { EDITOR_READERS } from '../../infrastructure/editor-readers-holder.constants';
import { editorToolSwitchedOn } from '../../infrastructure/vscode-editor-tool-setting';
import { VscodeTerminalTracker } from '../../infrastructure/vscode-terminal-capture';
import { registerAttachEditorCommands } from '../attach-editor-commands';
import { EditorReadersService } from '../editor-readers-service';

import type { FeatureHost, RegisterFeature } from '../feature-host.types';

const EXTRA_ID = 'editor-readers';
const IGNORE_FILE = '.clawai/ignore';

const panelMessageSchema = z.object({ type: z.literal('attach') }).strict();

function folderKey(host: FeatureHost): string {
  return workspaceFolderKey(host.workspaceScope.selectedFolder().uri.toString());
}

/** The user's exclusions and the folder's own ignore file, which can only add to them. */
async function excludedPatterns(
  host: FeatureHost,
  signal?: AbortSignal,
): Promise<readonly string[]> {
  const ignore = await host.studio.files.snapshot(
    { kind: 'update', rootKey: folderKey(host), path: IGNORE_FILE, content: '', beforeHash: null },
    signal,
  );
  // A file that exists but cannot be read stops the reading: its rules are unknown.
  if (ignore.kind !== 'missing' && ignore.text === undefined) {
    throw new Error(vscode.l10n.t('The .clawai/ignore file could not be read.'));
  }
  return [...host.configuration.read().exclude, ...ignoreFilePatterns(ignore.text ?? '')];
}

/**
 * Lets the agent look at open files, the selection, problems, the last terminal
 * commands and a paused debugger (`workspace.editor`, off until the user turns
 * it on), and lets the user attach the same things by hand.
 */
export const registerEditorReaders: RegisterFeature = (host) => {
  const scope = host.workspaceScope;
  const terminals = new VscodeTerminalTracker();
  const readers = new EditorReadersService({
    enabled: editorToolSwitchedOn,
    relativePath: (uri) => (scope.owns(uri) ? scope.relativePath(uri) : undefined),
    excludedPatterns: (signal) => excludedPatterns(host, signal),
    assertContained: (path) => host.studio.files.uriFor(folderKey(host), path, 'read'),
    capture: (terminal) => terminals.capture(terminal),
  });
  return [
    terminals,
    EDITOR_READERS.attach(readers),
    ...registerAttachEditorCommands({
      readers,
      insert: (block) => host.chatView.appendToComposer(block),
    }),
    host.chatView.extras.on(EXTRA_ID, async (payload) => {
      if (!panelMessageSchema.safeParse(payload).success) return;
      await vscode.commands.executeCommand('clawAI.attachFromEditor');
    }),
  ];
};
