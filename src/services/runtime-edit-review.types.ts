import type { VscodeFileTransactionAdapter } from '../infrastructure/vscode-file-transaction-adapter';
import type { DiffPreviewPort } from './safe-edit-confirmation';
import type { SafeEditService } from './safe-edit-service';

/** The request a run was started from, when it is still running. */
export type RequestOfRun = (
  runId: string,
) => { readonly prompt: string; readonly request?: string } | undefined;

/** What reading a proposed change needs. */
export type RuntimeEditReviewer = Pick<VscodeFileTransactionAdapter, 'rootUri' | 'snapshot'>;

/** The review surfaces the older engine already owns. */
export interface EditReviewPorts {
  readonly edits: Pick<SafeEditService, 'reviewProposal'>;
  readonly diff: Required<DiffPreviewPort>;
  readonly requestOf: RequestOfRun;
}
