import { z } from 'zod';

import type {
  GoalModeOpenMessage,
  GoalModeRefusedMessage,
  GoalModeStatusMessage,
} from './goal-mode-messages.types';

/**
 * What the host posts to the goal-mode panel: plain data, no markup. Here and not in
 * `webview/` because the goal-mode feature in `services/` builds them, and a service
 * must not import the layer above it. `webview/goal-mode-markup.ts` re-exports them.
 */
const goalModeStatusSchema = z.object({
  type: z.literal('goalModeStatus'),
  runId: z.string().min(1).max(200),
  statement: z.string().min(1).max(2_000),
  checks: z
    .array(
      z.object({
        id: z.string().min(1).max(50),
        text: z.string().min(1).max(500),
        state: z.enum(['met', 'open', 'waived']),
      }),
    )
    .min(1)
    .max(12),
  usageText: z.string().min(1).max(500),
  stateText: z.string().min(1).max(500),
  outcome: z.enum(['continue', 'stop-budget', 'stop-ended', 'stop-met', 'stop-stopped', 'waiting']),
});

export const goalModeOpenMessage: GoalModeOpenMessage = { type: 'goalModeOpen' };

/** The status update to post to the panel, or `null` when it is malformed. */
export function toGoalModeStatusMessage(
  status: Omit<GoalModeStatusMessage, 'type'>,
): GoalModeStatusMessage | null {
  const parsed = goalModeStatusSchema.safeParse({ type: 'goalModeStatus', ...status });
  return parsed.success ? parsed.data : null;
}

/** The refusal to post back when a start request was rejected. */
export function toGoalModeRefusedMessage(refusal: string): GoalModeRefusedMessage {
  return { type: 'goalModeRefused', refusal };
}
