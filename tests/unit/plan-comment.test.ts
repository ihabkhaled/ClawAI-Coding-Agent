import { describe, expect, it } from 'vitest';

import { renderImplementationPlanMarkdown } from '../../src/core/implementation-plan';
import {
  addPlanComment,
  approvePlanRevision,
  buildPlanRevisionRequest,
  createPlanCommentSession,
  isPlanRevisionApproved,
  locateCommentAnchor,
  recordPlanEdit,
} from '../../src/core/plan-comment';
import { MAX_PLAN_COMMENTS_PER_SESSION } from '../../src/core/plan-comment.constants';
import { planRevisionHash } from '../../src/core/plan-revision';
import { examplePlan as plan } from '../helpers/implementation-plan';

import type { PlanCommentSession } from '../../src/core/plan-comment.types';

const taskAnchor = { kind: 'task' as const, taskId: 'task-one' };
const lineAnchor = { kind: 'line' as const, startLine: 2, endLine: 2 };

describe('createPlanCommentSession', () => {
  it('opens with no comments and nothing approved', () => {
    expect(createPlanCommentSession(plan())).toEqual({
      revision: planRevisionHash(plan()),
      comments: [],
      approvedRevision: null,
    });
  });
});

describe('addPlanComment', () => {
  it('accepts a comment anchored to a real task', () => {
    const session = createPlanCommentSession(plan());
    const result = addPlanComment(session, plan(), { anchor: taskAnchor, text: 'Add a test' });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.session.comments).toHaveLength(1);
      expect(result.session.comments[0]).toMatchObject({ anchor: taskAnchor, text: 'Add a test' });
    }
  });

  it('accepts a comment anchored to a line', () => {
    const session = createPlanCommentSession(plan());
    const result = addPlanComment(session, plan(), { anchor: lineAnchor, text: 'Why this?' });

    expect(result).toMatchObject({ ok: true });
  });

  it('trims the comment text', () => {
    const session = createPlanCommentSession(plan());
    const result = addPlanComment(session, plan(), { anchor: taskAnchor, text: '  spaced  ' });

    expect(result.ok && result.session.comments[0]?.text).toBe('spaced');
  });

  it('refuses an empty comment', () => {
    const session = createPlanCommentSession(plan());

    expect(addPlanComment(session, plan(), { anchor: taskAnchor, text: '   ' })).toEqual({
      ok: false,
      refusal: 'empty',
    });
  });

  it('refuses a comment over the length limit', () => {
    const session = createPlanCommentSession(plan());
    const text = 'x'.repeat(4_001);

    expect(addPlanComment(session, plan(), { anchor: taskAnchor, text })).toEqual({
      ok: false,
      refusal: 'too-long',
    });
  });

  it('refuses a comment anchored to a task that does not exist', () => {
    const session = createPlanCommentSession(plan());

    expect(
      addPlanComment(session, plan(), { anchor: { kind: 'task', taskId: 'nope' }, text: 'hi' }),
    ).toEqual({ ok: false, refusal: 'unknown-task' });
  });

  it('refuses a line range that ends before it starts', () => {
    const session = createPlanCommentSession(plan());

    expect(
      addPlanComment(session, plan(), {
        anchor: { kind: 'line', startLine: 5, endLine: 2 },
        text: 'hi',
      }),
    ).toEqual({ ok: false, refusal: 'invalid-line-range' });
  });

  it('refuses a negative line number', () => {
    const session = createPlanCommentSession(plan());

    expect(
      addPlanComment(session, plan(), {
        anchor: { kind: 'line', startLine: -1, endLine: 0 },
        text: 'hi',
      }),
    ).toEqual({ ok: false, refusal: 'invalid-line-range' });
  });

  it('refuses a comment once the session is full', () => {
    let session: PlanCommentSession = createPlanCommentSession(plan());
    for (let index = 0; index < MAX_PLAN_COMMENTS_PER_SESSION; index += 1) {
      const result = addPlanComment(session, plan(), {
        anchor: taskAnchor,
        text: `note ${String(index)}`,
      });
      if (!result.ok) throw new Error('setup failed');
      session = result.session;
    }

    expect(addPlanComment(session, plan(), { anchor: taskAnchor, text: 'one too many' })).toEqual({
      ok: false,
      refusal: 'too-many-comments',
    });
  });
});

describe('recordPlanEdit', () => {
  it('rebinds the session to the edited plan revision', () => {
    const session = createPlanCommentSession(plan());
    const edited = plan({ goal: 'Reach parity, revised' });

    expect(recordPlanEdit(session, edited).revision).toBe(planRevisionHash(edited));
  });

  it('drops comments whose task no longer exists', () => {
    const session = createPlanCommentSession(plan());
    const commented = addPlanComment(session, plan(), { anchor: taskAnchor, text: 'fix this' });
    if (!commented.ok) throw new Error('setup failed');
    const edited = plan({
      tasks: [],
      stories: plan().stories.map((story) => ({ ...story, taskIds: [] })),
    });

    expect(recordPlanEdit(commented.session, edited).comments).toEqual([]);
  });

  it('keeps a line-anchored comment across an edit', () => {
    const session = createPlanCommentSession(plan());
    const commented = addPlanComment(session, plan(), { anchor: lineAnchor, text: 'still here' });
    if (!commented.ok) throw new Error('setup failed');

    expect(recordPlanEdit(commented.session, plan({ goal: 'moved on' })).comments).toHaveLength(1);
  });
});

describe('isPlanRevisionApproved / approvePlanRevision', () => {
  it('is not approved for a fresh session', () => {
    expect(isPlanRevisionApproved(createPlanCommentSession(plan()))).toBe(false);
  });

  it('approves the session current revision', () => {
    const session = createPlanCommentSession(plan());
    const result = approvePlanRevision(session, session.revision);

    expect(result.ok).toBe(true);
    if (result.ok) expect(isPlanRevisionApproved(result.session)).toBe(true);
  });

  it('refuses to approve a revision other than the current one', () => {
    const session = createPlanCommentSession(plan());

    expect(approvePlanRevision(session, 'sha256:not-this-one')).toEqual({
      ok: false,
      refusal: 'stale-revision',
    });
  });

  it('revokes approval once the plan is edited', () => {
    const session = createPlanCommentSession(plan());
    const approved = approvePlanRevision(session, session.revision);
    if (!approved.ok) throw new Error('setup failed');
    const afterEdit = recordPlanEdit(approved.session, plan({ goal: 'Reach parity, revised' }));

    expect(isPlanRevisionApproved(afterEdit)).toBe(false);
  });
});

describe('buildPlanRevisionRequest', () => {
  it('carries the revision, plan and comments for the model to read', () => {
    const session = createPlanCommentSession(plan());
    const commented = addPlanComment(session, plan(), { anchor: taskAnchor, text: 'please add x' });
    if (!commented.ok) throw new Error('setup failed');

    expect(buildPlanRevisionRequest(commented.session, plan())).toEqual({
      revision: session.revision,
      plan: plan(),
      comments: commented.session.comments,
    });
  });
});

describe('locateCommentAnchor', () => {
  it('anchors a line inside a step to that step', () => {
    const markdown = renderImplementationPlanMarkdown(plan());
    const headingLine = markdown.split('\n').findIndex((line) => line.startsWith('### task-one'));

    expect(locateCommentAnchor(markdown, headingLine + 2)).toEqual({
      kind: 'task',
      taskId: 'task-one',
    });
  });

  it('falls back to a line anchor above any step heading', () => {
    expect(locateCommentAnchor('# Title\n\nGoal: x\n', 2)).toEqual({
      kind: 'line',
      startLine: 2,
      endLine: 2,
    });
  });
});
