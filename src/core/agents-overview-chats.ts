import { activityForRun } from './chat-session-status';

import type {
  AgentOverviewChatState,
  AgentOverviewResumedRun,
} from './agents-overview-chats.types';
import type { AgentOverviewChatInput } from './agents-overview.types';

/**
 * What waits on the user. Its own entry, never a mark on a run: the panel shows
 * one approval at a time and it does not say which run asked, so marking every
 * run would count one question several times.
 */
function waitingEntry(state: AgentOverviewChatState): AgentOverviewChatInput[] {
  const question = state.questionRequest;
  if (question !== undefined) {
    return [
      {
        sessionId: `question:${question.id}`,
        subject: question.question,
        activity: 'awaiting-answer',
        stoppable: false,
        updatedAt: 0,
      },
    ];
  }
  const approval = state.approvalRequest;
  if (approval === undefined) return [];
  return [
    {
      sessionId: `approval:${approval.id}`,
      subject: approval.title,
      activity: 'awaiting-approval',
      stoppable: false,
      updatedAt: 0,
    },
  ];
}

function requestEntries(state: AgentOverviewChatState): AgentOverviewChatInput[] {
  const { active, pending } = state.generationQueue;
  return [
    ...active.map((entry) => ({
      sessionId: `request:${entry.id}`,
      subject: entry.prompt,
      // Still in the queue's active list, so it is running whatever phase it last reported.
      activity: 'running' as const,
      stoppable: true,
      updatedAt: entry.startedAt,
    })),
    ...pending.map((entry) => ({
      sessionId: `request:${entry.id}`,
      subject: entry.prompt,
      activity: 'queued' as const,
      stoppable: true,
      updatedAt: 0,
    })),
  ];
}

/** Runs the queue no longer holds but the panel still shows as moving or failed. */
function looseRunEntries(state: AgentOverviewChatState): AgentOverviewChatInput[] {
  const { active, pending } = state.generationQueue;
  const queued = new Set([...active, ...pending].map(({ id }) => id));
  return Object.entries(state.agentRuns).flatMap(([id, run]) => {
    const activity = activityForRun(run.phase, false);
    if (queued.has(id) || activity === 'idle') return [];
    return [
      {
        sessionId: `request:${id}`,
        subject: run.summary ?? run.phase,
        activity,
        stoppable: activity === 'running',
        updatedAt: 0,
      },
    ];
  });
}

/** Every chat request that runs, waits its turn, failed, or waits on the user. */
export function agentOverviewChats(
  state: AgentOverviewChatState,
  resumed: readonly AgentOverviewResumedRun[],
): AgentOverviewChatInput[] {
  return [
    ...waitingEntry(state),
    ...requestEntries(state),
    ...looseRunEntries(state),
    ...resumed.map(({ runId, label }) => ({
      sessionId: `run:${runId}`,
      subject: label,
      activity: 'running' as const,
      stoppable: true,
      updatedAt: 0,
    })),
  ];
}
