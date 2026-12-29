import { randomUUID } from 'node:crypto';

import * as vscode from 'vscode';

import { appliedEditId } from '../core/applied-edit-id';
import { ChangeLedger, MISSING_STATE, changeState } from '../core/change-order-ledger';
import { currentRunOwner } from '../core/run-owner';
import { workspaceFolderKey } from '../core/workspace-scope';

import type { ChangeState, CurrentFile, LedgerFile } from '../core/change-order.types';
import type { ExtensionSnapshot } from '../core/extension-state';
import type { FileTransactionPreview, PreparedFileOperation } from './file-transaction-service';
import type { RunChangeSources } from './run-change-recorder.types';
import type { EditReview } from './safe-edit-service';

function requestIsActive(snapshot: ExtensionSnapshot): boolean {
  return snapshot.generationQueue.active.some(({ kind }) => kind === 'agent' || kind === 'chat');
}

function fileUri(root: vscode.Uri, path: string): vscode.Uri {
  return vscode.Uri.joinPath(root, ...path.replaceAll('\\', '/').split('/'));
}

function textState(text: string | null): ChangeState {
  if (text === null) return MISSING_STATE;
  const state = changeState(new TextEncoder().encode(text));
  if (!text.includes('\uFFFD')) return state;
  // Read with replacement characters: this is not what the file really held.
  return { key: state.key, exists: true, isText: false, size: state.size };
}

/**
 * Remembers what the last run did to each file, from both ways the agent
 * writes: Runtime V2 file transactions and reviewed edit plans.
 *
 * In memory only, so it follows zero data retention and ends with the window.
 */
export class RunChangeRecorder implements vscode.Disposable {
  private readonly ledger = new ChangeLedger();
  /** Applied edit id to the ids of the files it touched, for one row's diff and undo. */
  private readonly edits = new Map<string, readonly string[]>();
  private readonly editOwners = new Map<string, string>();
  /** File id to the requests that changed it; a file nobody can be named for is absent. */
  private readonly owners = new Map<string, Set<string>>();
  private readonly ignored = new WeakSet<FileTransactionPreview>();
  private readonly subscriptions: { dispose(): void }[];
  private knownRuns: ReadonlySet<string> = new Set();
  /** Runs resumed after a restart, which have no request in the queue. */
  private resumedRuns: ReadonlySet<string> = new Set();
  private userId: string | undefined;
  private isRunning = false;
  private isRequestActive = false;
  private startsFresh = false;
  private hasNewChanges = false;
  private current = randomUUID();

  constructor(private readonly sources: RunChangeSources) {
    this.subscriptions = [
      sources.studio.transactions.onDidApply.subscribe((preview) => this.transaction(preview)),
      sources.safeEdits.onDidApply.subscribe((review) => this.review(review)),
      // Undo addresses files by folder, and the folders are no longer the same.
      vscode.workspace.onDidChangeWorkspaceFolders(() => {
        this.forget();
      }),
      {
        dispose: sources.state.subscribe((snapshot) => {
          this.observe(snapshot);
        }),
      },
    ];
  }

  get files(): readonly LedgerFile[] {
    return this.ledger.files;
  }

  /** The files one applied edit of the recorded run touched; none for any other id. */
  filesOf(editId: string): readonly string[] {
    return this.edits.get(editId) ?? [];
  }

  /** The request that applied one edit, when it is known. */
  ownerOfEdit(editId: string): string | undefined {
    return this.editOwners.get(editId);
  }

  /** The files one request changed, and those nobody can be named for. */
  filesOfRun(requestId: string): readonly LedgerFile[] {
    return this.ledger.files.filter(({ id }) => this.owners.get(id)?.has(requestId) !== false);
  }

  /** Whether a request other than this one changed the file too. */
  isSharedFile(fileId: string, requestId: string): boolean {
    return [...(this.owners.get(fileId) ?? [])].some((owner) => owner !== requestId);
  }

  /** Changes with every recorded change, so an older box cannot act on newer work. */
  get stamp(): string {
    return this.current;
  }

  /** False while the recorded changes still belong to an earlier run. */
  get changedThisRun(): boolean {
    return !this.startsFresh && this.ledger.files.length > 0;
  }

  /** Whether a request that may still write files is being worked on. */
  get isBusy(): boolean {
    return this.isRequestActive;
  }

  /** Leaves a transaction out of the record: the review's own undo is not agent work. */
  ignore(preview: FileTransactionPreview): void {
    this.ignored.add(preview);
  }

  /** The files as they are now. One that cannot be read is left out. */
  async currentFiles(): Promise<Map<string, CurrentFile>> {
    const current = new Map<string, CurrentFile>();
    for (const file of this.ledger.files) {
      const now = await this.read(file.rootKey, file.path);
      if (now !== undefined) current.set(file.id, now);
    }
    return current;
  }

  dispose(): void {
    for (const subscription of this.subscriptions) subscription.dispose();
    this.ledger.clear();
  }

  private forget(): void {
    this.ledger.clear();
    this.clearOwners();
    this.hasNewChanges = false;
    this.current = randomUUID();
  }

  private clearOwners(): void {
    this.edits.clear();
    this.editOwners.clear();
    this.owners.clear();
  }

  private observe(snapshot: ExtensionSnapshot): void {
    const userId = snapshot.user?.id;
    if (userId !== undefined && this.userId !== undefined && userId !== this.userId) this.forget();
    this.userId = userId ?? this.userId;
    this.isRequestActive = requestIsActive(snapshot);
    const runs = Object.values(snapshot.runtime.runs);
    this.resumedRuns = new Set(
      runs
        .filter(
          ({ runId, status }) =>
            status === 'running' &&
            (this.resumedRuns.has(runId) || (!this.isRequestActive && !this.knownRuns.has(runId))),
        )
        .map(({ runId }) => runId),
    );
    this.knownRuns = new Set(runs.map(({ runId }) => runId));
    const wasRunning = this.isRunning;
    this.isRunning = this.isRequestActive || this.resumedRuns.size > 0;
    if (this.isRunning && !wasRunning) this.startsFresh = true;
    if (this.isRunning || !this.hasNewChanges) return;
    this.hasNewChanges = false;
    this.sources.runEnded();
  }

  /** The last run's changes stay until the next run really changes a file. */
  private beginChange(): void {
    if (this.startsFresh) {
      this.ledger.clear();
      this.clearOwners();
    }
    this.startsFresh = false;
    this.current = randomUUID();
    if (this.isRunning) this.hasNewChanges = true;
  }

  private async transaction(preview: FileTransactionPreview): Promise<void> {
    if (this.ignored.has(preview)) return;
    for (const prepared of preview.prepared) {
      try {
        await this.operation(prepared);
      } catch (error: unknown) {
        this.sources.logger.warn('A file change is missing from the change review.', error);
      }
    }
    // After the records: the first of them may have started a new run's list.
    const editId = appliedEditId(preview);
    this.edits.set(editId, this.touched(preview));
    const owner = currentRunOwner();
    if (owner !== undefined) this.editOwners.set(editId, owner);
  }

  private touched({ prepared }: FileTransactionPreview): string[] {
    return prepared.flatMap(({ operation }) => {
      if (operation.kind === 'mkdir') return [];
      const root = this.sources.studio.files.rootUri(operation.rootKey);
      return [fileUri(root, operation.path).toString()];
    });
  }

  private async operation(prepared: PreparedFileOperation): Promise<void> {
    const { operation, before, afterBytes } = prepared;
    if (operation.kind === 'mkdir' || before.kind === 'directory') return;
    const { rootKey, path } = operation;
    const start = changeState(before.bytes);
    if (operation.kind === 'rename' || operation.kind === 'copy') {
      const { destination } = operation;
      // Only the letter case differs: on Windows and macOS that is one file.
      if (destination.toLowerCase() === path.toLowerCase()) return;
      if (operation.kind === 'rename') await this.record(rootKey, path, start, MISSING_STATE);
      const from = operation.kind === 'rename' ? path : undefined;
      await this.record(rootKey, destination, MISSING_STATE, start, from);
      return;
    }
    const expected = operation.kind === 'delete' ? MISSING_STATE : changeState(afterBytes);
    await this.record(rootKey, path, start, expected);
  }

  private async review(review: EditReview): Promise<void> {
    for (const preview of review.previews) {
      const rootKey = preview.rootKey ?? workspaceFolderKey(review.workspaceFolderUri);
      try {
        await this.record(
          rootKey,
          preview.path,
          textState(preview.before),
          textState(preview.after),
        );
      } catch (error: unknown) {
        this.sources.logger.warn('A file change is missing from the change review.', error);
      }
    }
  }

  /**
   * Records what the file really holds now: saving may have formatted it.
   * `expected` is used when it cannot be read back.
   */
  private async record(
    rootKey: string,
    path: string,
    before: ChangeState,
    expected: ChangeState,
    renamedFrom?: string,
  ): Promise<void> {
    const { files } = this.sources.studio;
    const root = files.rootUri(rootKey);
    const uri = fileUri(root, path);
    // A sub-agent's own worktree is not the user's workspace; its work arrives by merge.
    if (
      vscode.workspace.getWorkspaceFolder(uri) === undefined &&
      this.sources.studio.externalOutputs.resolve(rootKey) === undefined
    ) {
      return;
    }
    const after = (await this.read(rootKey, path))?.state ?? expected;
    this.beginChange();
    this.own(uri.toString());
    this.ledger.record({
      id: uri.toString(),
      rootKey,
      path,
      before,
      after,
      ...(renamedFrom === undefined ? {} : { renamedFrom: fileUri(root, renamedFrom).toString() }),
    });
  }

  private own(fileId: string): void {
    const owner = currentRunOwner();
    if (owner === undefined) return;
    this.owners.set(fileId, (this.owners.get(fileId) ?? new Set()).add(owner));
  }

  private async read(rootKey: string, path: string): Promise<CurrentFile | undefined> {
    try {
      const snapshot = await this.sources.studio.files.snapshot({
        kind: 'update',
        rootKey,
        path,
        content: '',
        beforeHash: null,
      });
      if (snapshot.kind === 'directory') return undefined;
      return { state: changeState(snapshot.bytes), hash: snapshot.hash };
    } catch {
      return undefined;
    }
  }
}
