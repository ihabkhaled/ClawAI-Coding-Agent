import * as vscode from 'vscode';

import { projectPolicySchema, type ProjectPolicy } from '../core/policy-v2';

import type { WorkspaceScopeService } from './workspace-scope-service';

const MAX_PROJECT_POLICY_BYTES = 256_000;

/** The effects the selected folder's policy says a person must approve. */
export function projectRequiredApprovals(
  workspaceScope: WorkspaceScopeService,
): () => Promise<readonly string[]> {
  return async () => (await new ProjectPolicyService(workspaceScope).load()).requireApproval;
}

export class ProjectPolicyService {
  constructor(private readonly workspaceScope: WorkspaceScopeService) {}

  async load(): Promise<ProjectPolicy> {
    const root = this.workspaceScope.selectedFolder().uri;
    const uri = vscode.Uri.joinPath(root, '.clawai', 'policies', 'policy.json');
    let bytes: Uint8Array;
    try {
      bytes = await vscode.workspace.fs.readFile(uri);
    } catch (error: unknown) {
      if (error instanceof vscode.FileSystemError && error.code === 'FileNotFound') {
        return projectPolicySchema.parse({});
      }
      throw error;
    }
    if (bytes.byteLength > MAX_PROJECT_POLICY_BYTES) {
      throw new Error(vscode.l10n.t('The workspace policy file is too large.'));
    }
    const decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    const candidate: unknown = JSON.parse(decoded);
    return projectPolicySchema.parse(candidate);
  }
}

/** A dialog over the whole window: a card in one panel was missed, or sat in a background tab. */
export async function confirmInFront(title: string, message: string): Promise<boolean> {
  const approve = vscode.l10n.t('Approve');
  const picked = await vscode.window.showWarningMessage(
    title,
    { modal: true, detail: message },
    approve,
  );
  return picked === approve;
}
