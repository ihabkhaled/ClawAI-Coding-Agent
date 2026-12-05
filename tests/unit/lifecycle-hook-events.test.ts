import { describe, expect, it } from 'vitest';

import { BLOCKABLE_NEW_HOOK_EVENTS, decideFromNewHook } from '../../src/core/lifecycle-hook-block';
import { NEW_HOOK_EVENTS } from '../../src/core/lifecycle-hook-events.constants';

import type {
  ApprovalRequestedHookPayload,
  BeforeCompactionHookPayload,
  InterruptHookPayload,
  NewHookEvent,
  NewHookEventPayload,
  SubAgentEndHookPayload,
  SubAgentStartHookPayload,
} from '../../src/core/lifecycle-hook-events.types';

describe('NEW_HOOK_EVENTS', () => {
  it('adds the five events the backlog item asks for, beyond the original four', () => {
    expect(NEW_HOOK_EVENTS).toEqual([
      'approval-requested',
      'interrupt',
      'before-compaction',
      'sub-agent-start',
      'sub-agent-end',
    ]);
  });

  it('has no duplicate with the other four events this extension already fires', () => {
    const original = new Set(['run-start', 'run-end', 'before-tool', 'after-tool']);

    for (const event of NEW_HOOK_EVENTS) {
      expect(original.has(event)).toBe(false);
    }
  });
});

describe('NewHookEventPayload', () => {
  it('shapes an approval-requested payload with no prompt or argument text', () => {
    const payload: ApprovalRequestedHookPayload = {
      event: 'approval-requested',
      toolName: 'workspace.files',
      requestId: 'req-1',
    };

    expect(Object.keys(payload).sort()).toEqual(['event', 'requestId', 'toolName']);
  });

  it('shapes an interrupt payload down to why it stopped', () => {
    const payload: InterruptHookPayload = { event: 'interrupt', reason: 'budget' };

    expect(payload.reason).toBe('budget');
  });

  it('shapes a before-compaction payload down to a size, not the messages themselves', () => {
    const payload: BeforeCompactionHookPayload = { event: 'before-compaction', messageCount: 42 };

    expect(payload.messageCount).toBe(42);
  });

  it('shapes a sub-agent-start payload with an id but no task text', () => {
    const payload: SubAgentStartHookPayload = { event: 'sub-agent-start', subAgentId: 'sub-1' };

    expect(Object.keys(payload).sort()).toEqual(['event', 'subAgentId']);
  });

  it('shapes a sub-agent-end payload with its outcome', () => {
    const payload: SubAgentEndHookPayload = {
      event: 'sub-agent-end',
      subAgentId: 'sub-1',
      outcome: 'failed',
    };

    expect(payload.outcome).toBe('failed');
  });

  it('narrows a union payload by its event, the way a caller actually reads it', () => {
    const payloads: NewHookEventPayload[] = [
      { event: 'approval-requested', toolName: 'runtime.journal', requestId: 'req-2' },
      { event: 'sub-agent-end', subAgentId: 'sub-2', outcome: 'completed' },
    ];

    const outcomes = payloads.map((payload) =>
      payload.event === 'sub-agent-end' ? payload.outcome : 'n/a',
    );

    expect(outcomes).toEqual(['n/a', 'completed']);
  });
});

describe('BLOCKABLE_NEW_HOOK_EVENTS', () => {
  it('only lists the events that have not happened yet', () => {
    expect(BLOCKABLE_NEW_HOOK_EVENTS).toEqual(['approval-requested', 'sub-agent-start']);
  });

  it('is a subset of NEW_HOOK_EVENTS', () => {
    for (const event of BLOCKABLE_NEW_HOOK_EVENTS) {
      expect(NEW_HOOK_EVENTS).toContain(event);
    }
  });
});

describe('decideFromNewHook', () => {
  it('blocks a blocking approval-requested hook that refuses', () => {
    expect(decideFromNewHook('approval-requested', true, 1, false)).toEqual({
      blocked: true,
      reason: 'refused',
    });
  });

  it('allows a blocking approval-requested hook that passes', () => {
    expect(decideFromNewHook('approval-requested', true, 0, false)).toEqual({
      blocked: false,
      reason: 'passed',
    });
  });

  it('blocks a blocking sub-agent-start hook that refuses', () => {
    expect(decideFromNewHook('sub-agent-start', true, 1, false)).toEqual({
      blocked: true,
      reason: 'refused',
    });
  });

  it('never blocks on a non-blocking hook, however it exits', () => {
    expect(decideFromNewHook('approval-requested', false, 1, false)).toEqual({
      blocked: false,
      reason: 'advisory-failure',
    });
  });

  it.each(['interrupt', 'before-compaction', 'sub-agent-end'] as const)(
    'never blocks on %s, because there is nothing left to prevent',
    (event: NewHookEvent) => {
      expect(decideFromNewHook(event, true, 1, false)).toEqual({
        blocked: false,
        reason: 'advisory-failure',
      });
    },
  );

  it('treats a timeout as silence, not refusal, even for a blockable event', () => {
    expect(decideFromNewHook('approval-requested', true, undefined, true)).toEqual({
      blocked: false,
      reason: 'timed-out',
    });
  });

  it('never returns an "allow" outcome: the only non-blocked reasons are passed, advisory-failure or timed-out', () => {
    const reasons = [
      decideFromNewHook('approval-requested', true, 0, false).reason,
      decideFromNewHook('approval-requested', false, 1, false).reason,
      decideFromNewHook('interrupt', true, 1, false).reason,
      decideFromNewHook('approval-requested', true, undefined, true).reason,
    ];

    for (const reason of reasons) {
      expect(['passed', 'advisory-failure', 'timed-out']).toContain(reason);
    }
  });
});
