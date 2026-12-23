import { z } from 'zod';

/**
 * Panel to host, for goal mode. It arrives inside the chat extra envelope, so
 * it has its own schema instead of a place in `chat-inbound-message.ts`.
 */
const goalModeInboundMessageSchema = z.discriminatedUnion('type', [
  // The required limits are sent as the plain numbers the user typed (turns,
  // minutes and dollars) and validated host-side by `parseGoalLoopLimits`,
  // the one place that owns what a valid limit is.
  z.object({
    type: z.literal('goalModeStart'),
    statement: z.string().trim().min(1).max(2_000),
    checks: z
      .array(
        z
          .object({ kind: z.enum(['command', 'person']), text: z.string().trim().min(1).max(500) })
          .strict(),
      )
      .min(1)
      .max(12),
    maxTurns: z.number(),
    maxMinutes: z.number(),
    maxSpendUsd: z.number(),
    threadId: z.string().min(1).max(200).optional(),
  }),
  // The user's stop. Carries nothing the host would have to validate before
  // acting on it at once.
  z.object({ type: z.literal('goalModeStop') }),
  // The user's answer to the checks only they can judge.
  z.object({
    type: z.literal('goalModeAnswer'),
    passed: z.boolean(),
    note: z.string().trim().max(500).default(''),
  }),
  // A panel that just loaded asks whether there is anything to show.
  z.object({ type: z.literal('goalModeSync') }),
]);

export type GoalModeInboundMessage = z.infer<typeof goalModeInboundMessageSchema>;

/** The parsed message, or `null` when the panel sent something malformed. */
export function parseGoalModeInboundMessage(raw: unknown): GoalModeInboundMessage | null {
  const parsed = goalModeInboundMessageSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}
