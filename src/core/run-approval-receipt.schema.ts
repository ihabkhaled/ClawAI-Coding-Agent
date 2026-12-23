import { z } from 'zod';

const shape = {
  /** The run that made the call: a sub-agent's differs from the journal it is written to. */
  invocationRunId: z.string().min(8).max(200),
  invocationId: z.string().min(8).max(200),
  invocationHash: z.string().regex(/^sha256:[a-f0-9]{64}$/u),
  /** `approvalArgumentHash` of the call: the fingerprint its card showed. Absent in older journals. */
  argumentHash: z
    .string()
    .regex(/^sha256:[a-f0-9]{64}$/u)
    .optional(),
  toolName: z.string().min(2).max(80),
  operation: z.string().min(1).max(80),
  /** The person at the card, or the second model of reviewed auto mode. */
  decidedBy: z.enum(['user', 'reviewer']),
  decidedAt: z.iso.datetime({ offset: true }),
};

/**
 * What was decided about one call that needed an approval, and by whom.
 *
 * Every variant is strict, so no argument, path, prompt, token or secret can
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
  // The reviewer was asked and gave no usable yes or no; the person's own receipt follows.
  z
    .object({ ...shape, decision: z.literal('deferred'), decidedBy: z.literal('reviewer') })
    .strict(),
]);
