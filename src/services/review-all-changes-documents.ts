import * as vscode from 'vscode';

import { stateText } from '../core/change-order-review';

import type { ChangeState, ReviewRow } from '../core/change-order.types';

const SCHEME = 'clawai-changes';

/** Reviews whose text stays available, so a tab that is still open can be reopened. */
const MAX_KEPT_REVIEWS = 3;

/** One entry of the `vscode.changes` command: the file, its original and its modified side. */
type ChangeResource = [vscode.Uri, vscode.Uri | undefined, vscode.Uri | undefined];

/** Serves the recorded side of a change as a read-only document. Nothing is written to disk. */
export class ReviewAllChangesDocuments
  implements vscode.TextDocumentContentProvider, vscode.Disposable
{
  private readonly reviews = new Map<number, Map<string, string>>();
  private readonly registration: vscode.Disposable;
  private lastReview = 0;

  constructor() {
    this.registration = vscode.workspace.registerTextDocumentContentProvider(SCHEME, this);
  }

  provideTextDocumentContent(uri: vscode.Uri): string {
    for (const texts of this.reviews.values()) {
      const text = texts.get(uri.toString());
      if (text !== undefined) return text;
    }
    return '';
  }

  /** The rows in the order given. A new file has no original side, a deleted one no modified side. */
  resources(rows: readonly ReviewRow[]): ChangeResource[] {
    this.lastReview += 1;
    const texts = new Map<string, string>();
    this.reviews.set(this.lastReview, texts);
    for (const id of this.reviews.keys()) {
      if (id <= this.lastReview - MAX_KEPT_REVIEWS) this.reviews.delete(id);
    }
    const side = (
      name: string,
      index: number,
      row: ReviewRow,
      state: ChangeState,
    ): vscode.Uri | undefined => {
      if (!state.exists) return undefined;
      const uri = vscode.Uri.from({
        scheme: SCHEME,
        path: `/${String(this.lastReview)}/${name}/${String(index)}/${row.path.replaceAll('\\', '/')}`,
      });
      texts.set(uri.toString(), stateText(state));
      return uri;
    };
    return rows.map((row, index) => {
      const file = vscode.Uri.parse(row.id);
      const after = row.live && row.after.exists ? file : side('after', index, row, row.after);
      return [file, side('before', index, row, row.before), after];
    });
  }

  dispose(): void {
    this.registration.dispose();
    this.reviews.clear();
  }
}
