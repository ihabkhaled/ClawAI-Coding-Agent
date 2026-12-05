import { z } from 'zod';

/**
 * Panel to host, for goal mode.
 *
 * Kept apart from `chat-inbound-message.ts`'s schema rather than added to it,
 * so this wave touches no file the running gate agent might also be editing.
 * A later wave folds this union into the main one.
 */
export const goalModeInboundMessageSchema = z.discriminatedUnion('type', [
  // The required limits are sent as the plain numbers the user typed — turns,
  // minutes and dollars — and validated host-side by `parseGoalLoopLimits`,
  // the one place that owns what a valid limit is.
  z.object({
    type: z.literal('goalModeStart'),
    requestId: z.uuid(),
    statement: z.string().trim().min(1).max(2_000),
    checks: z.array(z.string().trim().min(1).max(500)).min(1).max(12),
    maxTurns: z.number().int(),
    maxMinutes: z.number(),
    maxSpendUsd: z.number(),
  }),
  // The user's stop. Carries no limit or check data, so there is nothing in
  // it for the host to re-validate before acting on it at once.
  z.object({
    type: z.literal('goalModeStop'),
    requestId: z.uuid(),
  }),
]);

export type GoalModeInboundMessage = z.infer<typeof goalModeInboundMessageSchema>;

/** The parsed message, or `null` when the panel sent something malformed. */
export function parseGoalModeInboundMessage(raw: unknown): GoalModeInboundMessage | null {
  const parsed = goalModeInboundMessageSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}
