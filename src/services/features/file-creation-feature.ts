import * as vscode from 'vscode';

import { zeroRetentionRefusalMessage } from '../../backend/zero-retention-messages';
import {
  FileCreationError,
  fileCreationFormats,
  numberedPath,
  planFileCreation,
  prepareFileSource,
} from '../../core/file-creation';
import {
  FILE_CREATION_FORMATS,
  FILE_CREATION_NAME_ATTEMPTS,
} from '../../core/file-creation.constants';
import { workspaceFolderKey } from '../../core/workspace-scope';
import { zeroRetentionPosture } from '../../core/zero-retention-posture';
import { createWorkspaceFile } from '../../infrastructure/file-creation-flow';
import { UserCommandFileCreationWorkspace } from '../../infrastructure/vscode-file-creation-workspace';
import { backendFileCreation } from '../backend-file-creation';
import { withFailureNotice } from '../command-failure-notice';
import { userProtectedPaths } from '../feature-settings';
import { fileCreationFolder, fileCreationKeptNotice } from '../file-creation-approval';
import { fileCreationMessage } from '../file-creation-messages';

import type { FileCreationPlan, FileCreationSource } from '../../core/file-creation.types';
import type {
  CreatedWorkspaceFile,
  FileCreationFlowPorts,
} from '../../infrastructure/file-creation-flow.types';
import type { FeatureHost, RegisterFeature } from '../feature-host.types';

const COMMAND = 'clawAI.createFileFromAnswer';
const SUGGESTED_NAME = 'clawai-document';
const RECENT_MESSAGES = 20;

/** The selection when there is one, else the newest answer of the open chat. */
async function sourceText(host: FeatureHost): Promise<string> {
  const editor = vscode.window.activeTextEditor;
  const selected = editor === undefined ? '' : editor.document.getText(editor.selection);
  if (selected.trim() !== '') return selected;
  const threadId = host.chatView.activeThreadId();
  if (threadId === undefined) throw new FileCreationError('no-source');
  const messages = await host.backend().listMessages(threadId, RECENT_MESSAGES);
  const time = (value: string | Date | undefined): number =>
    value === undefined ? 0 : new Date(value).getTime();
  const [newest] = messages
    .filter((message) => message.role === 'ASSISTANT' && message.content.trim() !== '')
    .sort((left, right) => time(right.createdAt) - time(left.createdAt));
  if (newest === undefined) throw new FileCreationError('no-source');
  return newest.content;
}

/** A name that is free now, so the suggestion never collides with an earlier file. */
async function freeName(
  ports: FileCreationFlowPorts,
  rootKey: string,
  first: string,
): Promise<string> {
  for (let attempt = 1; attempt <= FILE_CREATION_NAME_ATTEMPTS; attempt += 1) {
    const name = attempt === 1 ? first : numberedPath(first, attempt);
    if (!(await ports.workspace.exists(rootKey, name))) return name;
  }
  return first;
}

/** What is wrong with a typed path, or undefined when it can be used. */
function pathProblem(path: string, format: string): string | undefined {
  try {
    planFileCreation({ path, format, protectedPaths: userProtectedPaths() });
    return undefined;
  } catch (error: unknown) {
    if (error instanceof FileCreationError) return fileCreationMessage(error.problem);
    throw error;
  }
}

/** Asks for the format and the place; undefined when the user closed either. */
async function choosePlan(
  ports: FileCreationFlowPorts,
  rootKey: string,
): Promise<FileCreationPlan | undefined> {
  const picked = await vscode.window.showQuickPick(
    fileCreationFormats().map((format) => ({
      label: FILE_CREATION_FORMATS[format].server,
      description: `.${format}`,
      format,
    })),
    { title: vscode.l10n.t('Create a file'), placeHolder: vscode.l10n.t('Choose a format') },
  );
  if (picked === undefined) return undefined;
  const { format } = picked;
  const path = await vscode.window.showInputBox({
    title: vscode.l10n.t('Create a file'),
    prompt: vscode.l10n.t('File name, or a path inside the workspace'),
    value: await freeName(ports, rootKey, `${SUGGESTED_NAME}.${format}`),
    validateInput: (value) => pathProblem(value, format),
  });
  return path === undefined
    ? undefined
    : planFileCreation({ path, format, protectedPaths: userProtectedPaths() });
}

async function confirmed(plan: FileCreationPlan, source: FileCreationSource): Promise<boolean> {
  const create = vscode.l10n.t('Create file');
  const detail = [
    vscode.l10n.t('Format: {0}', plan.spec.server),
    vscode.l10n.t('Folder: {0}', fileCreationFolder(plan)),
    vscode.l10n.t('Text to send: {0} bytes', String(source.bytes)),
    ...(source.redactedLines === 0
      ? []
      : [vscode.l10n.t('Passwords and keys hidden on {0} line(s).', String(source.redactedLines))]),
    fileCreationKeptNotice(),
  ].join('\n');
  const answer = await vscode.window.showInformationMessage(
    vscode.l10n.t('Create {0}?', plan.name),
    { modal: true, detail },
    create,
  );
  return answer === create;
}

/** Undefined when the user cancelled. */
async function createWithProgress(
  ports: FileCreationFlowPorts,
  input: { readonly rootKey: string; readonly plan: FileCreationPlan; readonly text: string },
): Promise<CreatedWorkspaceFile | undefined> {
  return vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Notification,
      title: vscode.l10n.t('Creating {0}', input.plan.name),
      cancellable: true,
    },
    async (_progress, token) => {
      const abort = new AbortController();
      const cancelled = token.onCancellationRequested(() => {
        abort.abort();
      });
      if (token.isCancellationRequested) abort.abort();
      try {
        return await createWorkspaceFile(
          ports,
          {
            rootKey: input.rootKey,
            path: input.plan.path,
            format: input.plan.format,
            text: input.text,
          },
          abort.signal,
        );
      } catch (error: unknown) {
        if (abort.signal.aborted) return undefined;
        throw error;
      } finally {
        cancelled.dispose();
      }
    },
  );
}

async function offerToShow(host: FeatureHost, rootKey: string, path: string): Promise<void> {
  const show = vscode.l10n.t('Show file');
  const answer = await vscode.window.showInformationMessage(
    vscode.l10n.t('Created {0}.', path),
    show,
  );
  if (answer !== show) return;
  const uri = await host.studio.files.uriFor(rootKey, path, 'read');
  await vscode.commands.executeCommand('revealInExplorer', uri);
}

async function createFile(host: FeatureHost, ports: FileCreationFlowPorts): Promise<void> {
  if (!ports.workspace.isTrusted()) throw new FileCreationError('untrusted');
  if (zeroRetentionPosture.current().active) {
    await vscode.window.showWarningMessage(zeroRetentionRefusalMessage('file-creation'));
    return;
  }
  const rootKey = workspaceFolderKey(host.workspaceScope.selectedFolder().uri.toString());
  const text = await sourceText(host);
  const source = prepareFileSource(text);
  const plan = await choosePlan(ports, rootKey);
  if (plan === undefined) return;
  if (await ports.workspace.exists(rootKey, plan.path)) {
    throw new FileCreationError('already-exists');
  }
  if (!(await confirmed(plan, source))) return;
  const created = await createWithProgress(ports, { rootKey, plan, text });
  if (created === undefined) {
    void vscode.window.showInformationMessage(
      vscode.l10n.t('Creating the file was cancelled. Nothing was saved in the workspace.'),
    );
    return;
  }
  await offerToShow(host, rootKey, created.path);
}

async function showProblem(error: FileCreationError): Promise<void> {
  await vscode.window.showWarningMessage(fileCreationMessage(error.problem));
}

/**
 * "Create a file from this answer or selection": the same path the agent's
 * `workspace.create-file` takes, with the user choosing the format and the place.
 */
export const registerFileCreation: RegisterFeature = (host) => {
  let running = false;
  return [
    vscode.commands.registerCommand(COMMAND, async () => {
      if (running) {
        void vscode.window.showInformationMessage(
          vscode.l10n.t('ClawAI is already creating a file.'),
        );
        return;
      }
      running = true;
      try {
        const { files, transactions, stores } = host.studio;
        const ports: FileCreationFlowPorts = {
          server: backendFileCreation(host.backend),
          workspace: new UserCommandFileCreationWorkspace(
            files,
            transactions,
            stores.artifacts,
            userProtectedPaths,
          ),
        };
        await withFailureNotice(async () => {
          try {
            await createFile(host, ports);
          } catch (error: unknown) {
            if (!(error instanceof FileCreationError)) throw error;
            await showProblem(error);
          }
        });
      } finally {
        running = false;
      }
    }),
  ];
};
