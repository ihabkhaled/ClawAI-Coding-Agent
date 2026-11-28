import type { approvalReceiptSchema } from './run-approval-receipt.schema';
import type { z } from 'zod';

export type ApprovalReceipt = z.infer<typeof approvalReceiptSchema>;

/** Write-only on purpose: the side that grants permission has no way to read a receipt back. */
export interface ApprovalReceiptSink {
  recordApprovalReceipt(receipt: ApprovalReceipt): Promise<void>;
}

/** What is reported when a receipt could not be written. Ids and the decision only. */
export type ApprovalReceiptFailure = Pick<
  ApprovalReceipt,
  'invocationRunId' | 'invocationId' | 'decision'
>;

export type ApprovalReceiptFailureReporter = (failure: ApprovalReceiptFailure) => void;
