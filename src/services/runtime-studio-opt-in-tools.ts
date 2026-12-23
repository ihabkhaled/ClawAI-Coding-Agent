import * as vscode from 'vscode';

import {
  ContractToolExecutor,
  contractToolDefinition,
} from '../infrastructure/contract-tool-executor';
import { EDITOR_READERS } from '../infrastructure/editor-readers-holder.constants';
import { EditorToolExecutor, editorToolDefinition } from '../infrastructure/editor-tool-executor';
import {
  HttpRequestToolExecutor,
  httpRequestToolDefinition,
} from '../infrastructure/http-request-tool-executor';
import {
  ShellScriptToolExecutor,
  shellScriptToolDefinition,
} from '../infrastructure/shell-script-tool-executor';
import {
  SshReadToolExecutor,
  sshReadToolDefinition,
} from '../infrastructure/ssh-read-tool-executor';
import {
  currentOptInToolValues,
  liveOptInToolSettings,
} from '../infrastructure/vscode-opt-in-tool-settings';

import type { VscodeFileTransactionAdapter } from '../infrastructure/vscode-file-transaction-adapter';
import type { RuntimeToolRegistration } from './runtime-tool-router';

/**
 * The tools that stay off until the user switches them on in settings.
 *
 * Registered unconditionally and offered only when the capability manifest
 * advertises them, which it does only for a non-empty `clawAI.tools.httpAllowHosts`,
 * a true `clawAI.tools.shellEnabled` or `clawAI.tools.contractChecksEnabled`, or an
 * enabled `~/.clawai/ssh-hosts.json`. Each executor also checks its switch
 * on every call, so turning a setting off stops a run that was already offered
 * the tool.
 */
export function optInToolRegistrations(
  files: VscodeFileTransactionAdapter,
): RuntimeToolRegistration[] {
  const settings = liveOptInToolSettings();
  const resolveRoot = (key: string): string => files.workspaceRootUri(key).fsPath;
  return [
    { definition: httpRequestToolDefinition, executor: new HttpRequestToolExecutor(settings) },
    {
      definition: shellScriptToolDefinition,
      executor: new ShellScriptToolExecutor(settings, resolveRoot),
    },
    {
      definition: contractToolDefinition,
      executor: new ContractToolExecutor(
        {
          enabled: () => currentOptInToolValues().contractChecksEnabled,
          httpAllowHosts: settings.httpAllowHosts,
        },
        resolveRoot,
      ),
    },
    {
      definition: editorToolDefinition,
      executor: new EditorToolExecutor(() => EDITOR_READERS.current()),
    },
    {
      definition: sshReadToolDefinition,
      executor: new SshReadToolExecutor({
        workspaceRoots: () =>
          (vscode.workspace.workspaceFolders ?? []).map((folder) => folder.uri.fsPath),
      }),
    },
  ];
}
