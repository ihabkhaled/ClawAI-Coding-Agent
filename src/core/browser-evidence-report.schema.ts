import { z } from 'zod';

import {
  MAX_BROWSER_EVIDENCE_COMMENT_CHARS,
  MAX_BROWSER_EVIDENCE_COMMENTS,
  MAX_BROWSER_EVIDENCE_CONSOLE_ENTRIES,
  MAX_BROWSER_EVIDENCE_CONSOLE_MESSAGE_CHARS,
  MAX_BROWSER_EVIDENCE_FAILURE_CHARS,
  MAX_BROWSER_EVIDENCE_METHOD_CHARS,
  MAX_BROWSER_EVIDENCE_NETWORK_ENTRIES,
  MAX_BROWSER_EVIDENCE_NETWORK_URL_CHARS,
  MAX_BROWSER_EVIDENCE_SCREENSHOTS,
  MAX_BROWSER_EVIDENCE_STEPS,
} from './browser-evidence-report.constants';
import { browserOperationSchema } from './browser-operation';

import type { BrowserEvidenceReport } from './browser-evidence-report.types';

const idSchema = z.string().min(1).max(200);
const timestampSchema = z.string().min(1).max(40);
const countSchema = z.number().int().nonnegative();
const failureSchema = z.string().max(MAX_BROWSER_EVIDENCE_FAILURE_CHARS);

export const browserEvidenceCommentTargetSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('step'), stepId: idSchema }).strict(),
  z.object({ kind: z.literal('screenshot'), screenshotId: idSchema }).strict(),
]);

/** A stored report read back from disk: checked like any other input, never trusted. */
export const browserEvidenceReportSchema: z.ZodType<BrowserEvidenceReport> = z
  .object({
    reportId: idSchema,
    sessionId: idSchema,
    threadId: idSchema.optional(),
    createdAt: timestampSchema,
    steps: z
      .array(
        z
          .object({
            stepId: idSchema,
            operation: browserOperationSchema.shape.operation,
            timestamp: timestampSchema,
            origin: z.string().max(2_048).optional(),
            screenshotId: idSchema.optional(),
            consoleFailureCount: countSchema,
            networkFailureCount: countSchema,
            failureText: failureSchema.optional(),
          })
          .strict(),
      )
      .max(MAX_BROWSER_EVIDENCE_STEPS),
    screenshots: z
      .array(
        z
          .object({
            screenshotId: idSchema,
            stepId: idSchema,
            relativePath: z.string().min(1).max(1_024),
            hash: z.string().min(1).max(100),
          })
          .strict(),
      )
      .max(MAX_BROWSER_EVIDENCE_SCREENSHOTS),
    consoleEntries: z
      .array(
        z
          .object({
            timestamp: timestampSchema,
            level: z.enum(['log', 'info', 'warn', 'error']),
            message: z.string().max(MAX_BROWSER_EVIDENCE_CONSOLE_MESSAGE_CHARS),
          })
          .strict(),
      )
      .max(MAX_BROWSER_EVIDENCE_CONSOLE_ENTRIES),
    networkEntries: z
      .array(
        z
          .object({
            timestamp: timestampSchema,
            method: z.string().max(MAX_BROWSER_EVIDENCE_METHOD_CHARS),
            url: z.string().max(MAX_BROWSER_EVIDENCE_NETWORK_URL_CHARS),
            status: z.number().int().optional(),
            failureText: failureSchema.optional(),
          })
          .strict(),
      )
      .max(MAX_BROWSER_EVIDENCE_NETWORK_ENTRIES),
    comments: z
      .array(
        z
          .object({
            commentId: idSchema,
            target: browserEvidenceCommentTargetSchema,
            text: z.string().min(1).max(MAX_BROWSER_EVIDENCE_COMMENT_CHARS),
            createdAt: timestampSchema,
          })
          .strict(),
      )
      .max(MAX_BROWSER_EVIDENCE_COMMENTS),
  })
  .strict();
