import { randomUUID } from 'node:crypto';

import * as vscode from 'vscode';

import { isRouterSelectedMode } from '../../core/configuration';
import { buildFixRunRequest } from '../../core/fix-with-clawai';
import { REVIEW_PROBLEM_SOURCE } from '../../core/review-problems.constants';
import {
  MAX_REVIEW_GUIDANCE_CHARS,
  REVIEW_GUIDANCE_FILENAME,
} from '../../core/review-repo-guidance.constants';
import { advertisedWorkspaceRootKey } from '../../core/workspace-scope';
import { gitMergeBase, isBranchName } from '../../infrastructure/git-merge-base';
import { ReviewProblemsPublisher } from '../../infrastructure/review-problems-publisher';
import { openFixRun } from '../open-fix-run';
import { registerReviewMyChangesCommands } from '../register-review-my-changes';
import { ReviewDiffSource } from '../review-diff-source';
import { ReviewFindingCodeActionsProvider } from '../review-finding-code-actions';
import { ReviewMyChangesService } from '../review-my-changes-service';

import type { Finding } from '../../core/findings';
import type { FeatureHost, RegisterFeature } from '../feature-host.types';
import type { ReviewModelChoice } from '../register-review-my-changes.types';

/** One UTF-8 character is at most four bytes; a larger file is over the cap whatever it holds. */
const MAX_GUIDANCE_BYTES = MAX_REVIEW_GUIDANCE_CHARS * 4;

/** `REVIEW.md` at the folder root; any problem reading it means there is no guidance. */
async function readGuidance(folder: vscode.WorkspaceFolder): Promise<string | undefined> {
  const uri = vscode.Uri.joinPath(folder.uri, REVIEW_GUIDANCE_FILENAME);
  try {
    if ((await vscode.workspace.fs.stat(uri)).size > MAX_GUIDANCE_BYTES) return undefined;
    return new TextDecoder().decode(await vscode.workspace.fs.readFile(uri));
  } catch {
    return undefined;
  }
}

/** The branch a pull request would target; `main` when Git cannot say. */
async function defaultBaseBranch(host: FeatureHost, rootKey: string): Promise<string> {
  try {
    const receipt = await host.studio.git.execute({ rootKey, operation: 'pr-readiness' });
    return receipt.pullRequest?.facts.baseBranch ?? 'main';
  } catch {
    return 'main';
  }
}

/** The model picked in the chat, so the cost class shown is the one that is spent. */
function modelChoice(host: FeatureHost): ReviewModelChoice {
  const { routingMode, selectedModel, models } = host.state.snapshot;
  if (isRouterSelectedMode(routingMode)) {
    return { label: vscode.l10n.t('Automatic routing'), routingMode };
  }
  const entry = models.find((model) => model.key === selectedModel);
  if (entry === undefined) {
    throw new Error(vscode.l10n.t('The selected model is not available.'));
  }
  return {
    label: entry.displayName,
    model: { provider: entry.provider, model: entry.model },
    ...(entry.costClass === undefined ? {} : { costBand: entry.costClass }),
  };
}

/**
 * Hands one finding to the same fix run the editor's quick fix opens. The text
 * came from a model reading the repository, so it goes through the builder that
 * caps it and marks it as untrusted data.
 */
async function sendToFix(host: FeatureHost, finding: Finding): Promise<void> {
  const line = finding.line ?? 1;
  const built = buildFixRunRequest({
    kind: 'diagnostic',
    path: finding.path,
    line,
    column: 1,
    source: REVIEW_PROBLEM_SOURCE,
    message: `${finding.title}: ${finding.detail}\n${finding.remediation}`,
  });
  if (!built.ok) throw new Error(vscode.l10n.t('That file cannot be opened in a fix run.'));
  await openFixRun(host, built.request);
}

export const registerReviewMyChanges: RegisterFeature = (host) => {
  // The folder under review, and the one the shown findings are about. They
  // differ while a second review is being prepared in another folder.
  let reviewed: vscode.WorkspaceFolder | undefined;
  let published: vscode.WorkspaceFolder | undefined;

  const problems = new ReviewProblemsPublisher({
    resolve: (relativePath) => {
      published = reviewed ?? host.workspaceScope.selectedFolder();
      return vscode.Uri.joinPath(published.uri, relativePath);
    },
  });
  const service = new ReviewMyChangesService(
    new ReviewDiffSource({
      git: host.studio.git,
      isRepositoryTop: async (rootKey) => {
        try {
          await vscode.workspace.fs.stat(
            vscode.Uri.joinPath(host.studio.files.workspaceRootUri(rootKey), '.git'),
          );
          return true;
        } catch {
          return false;
        }
      },
      mergeBase: (rootKey, baseBranch, signal) =>
        gitMergeBase(host.studio.files.workspaceRootUri(rootKey).fsPath, baseBranch, signal),
    }),
    host.studio.subAgents,
    problems,
    {
      sendToFix: async (finding) => {
        if (published?.uri.toString() !== host.workspaceScope.selectedFolder().uri.toString()) {
          throw new Error(
            vscode.l10n.t('Select the folder that was reviewed, then send the finding again.'),
          );
        }
        await sendToFix(host, finding);
      },
    },
  );
  return [
    problems,
    vscode.languages.registerCodeActionsProvider('*', new ReviewFindingCodeActionsProvider(), {
      providedCodeActionKinds: ReviewFindingCodeActionsProvider.providedCodeActionKinds,
    }),
    ...registerReviewMyChangesCommands({
      service,
      workspaceTrusted: () => vscode.workspace.isTrusted,
      agentBusy: () =>
        host.state.snapshot.generationQueue.active.some((request) => request.kind === 'agent'),
      currentRootKey: () => {
        if (host.workspaceScope.selectedFolderPath() === undefined) return undefined;
        reviewed = host.workspaceScope.selectedFolder();
        return advertisedWorkspaceRootKey(reviewed.index);
      },
      currentEpochs: () => host.studio.epochs,
      newRunId: () => `review:${randomUUID()}`,
      readReviewGuidance: async () => (reviewed === undefined ? undefined : readGuidance(reviewed)),
      defaultBaseBranch: (rootKey) => defaultBaseBranch(host, rootKey),
      isBranchName,
      modelChoice: () => modelChoice(host),
      findFinding: (findingKey) => problems.find(findingKey),
      withdraw: (findings) => {
        host.studio.stores.findings.discard(findings);
      },
      logError: (message) => {
        host.logger.error(message);
      },
    }),
  ];
};
