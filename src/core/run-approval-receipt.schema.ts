import { z } from 'zod';

const shape = {
  /** The run that made the call: a sub-agent's differs from the journal it is written to. */
  invocationRunId: z.string().min(8).max(200),
  invocationId: z.string().min(8).max(200),
  invocationHash: z.string().regex(/^sha256:[a-f0-9]{64}$/u),
  toolName: z.string().min(2).max(80),
  operation: z.string().min(1).max(80),
  decidedBy: z.literal('user'),
  decidedAt: z.iso.datetime({ offset: true }),
};

/**
 * What the user decided at one approval card.
 *
 * Both variants are strict, so no argument, path, prompt, token or secret can
 * ride along into the journal. Only an approval has an expiry.
 */
export const approvalReceiptSchema = z.discriminatedUnion('decision', [
  z
    .object({
      ...shape,
      decision: z.literal('approved'),
      expiresAt: z.iso.datetime({ offset: true }),
    })
    .strict(),
  z.object({ ...shape, decision: z.literal('denied') }).strict(),
]);
