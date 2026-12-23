import * as vscode from 'vscode';

import type { GitExtensionExports, GitRepositoryView } from './vscode-git-repositories.types';

/** The repositories the editor has open; undefined when Git is switched off or missing. */
export async function openGitRepositories(): Promise<readonly GitRepositoryView[] | undefined> {
  const extension = vscode.extensions.getExtension<GitExtensionExports>('vscode.git');
  if (extension === undefined) return undefined;
  const git = extension.isActive ? extension.exports : await extension.activate();
  // `getAPI` throws while the user's `git.enabled` is off.
  return git.enabled ? git.getAPI(1).repositories : undefined;
}

/** The folder of the Source Control entry whose title button was pressed, if one was. */
export function sourceControlFolder(argument: unknown): string | undefined {
  if (typeof argument !== 'object' || argument === null || !('rootUri' in argument))
    return undefined;
  const root = argument.rootUri;
  if (typeof root !== 'object' || root === null || !('fsPath' in root)) return undefined;
  return typeof root.fsPath === 'string' ? root.fsPath : undefined;
}
