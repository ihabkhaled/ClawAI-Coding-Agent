import { describe, expect, it, vi } from 'vitest';

import { ReviewMyChangesService } from '../../src/services/review-my-changes-service';

import type { ReviewDimension } from '../../src/core/code-review.types';
import type { Finding } from '../../src/core/findings';
import type { SubAgentGraph, SubAgentOutcome } from '../../src/core/multi-agent-dag';
import type {
  ReviewAgentRunnerPort,
  ReviewDiffPort,
  ReviewDiffResult,
  ReviewFixRunPort,
  ReviewMyChangesRequest,
  ReviewProblemsPort,
} from '../../src/services/review-my-changes-service.types';

const diff = [
  'diff --git a/src/auth.ts b/src/auth.ts',
  '--- a/src/auth.ts',
  '+++ b/src/auth.ts',
  '@@ -1 +1 @@',
  '-a',
  '+b',
].join('\n');

const epochs = { account: 1, workspace: 2, target: 3, policy: 4 };

function finding(overrides: Partial<Finding> = {}): Finding {
  return {
    title: 'Null dereference',
    severity: 'high',
    confidence: 'low',
    path: 'src/auth.ts',
    line: 3,
    detail: 'd',
    remediation: 'r',
    ...overrides,
  };
}

function diffPort(result: ReviewDiffResult, calls: unknown[] = []): ReviewDiffPort {
  return {
    getDiff: (request) => {
      calls.push(request);
      return Promise.resolve(result);
    },
  };
}

function agentsPort(
  outcomesByDimensions: (dimensions: readonly ReviewDimension[]) => readonly SubAgentOutcome[],
  graphs: SubAgentGraph[] = [],
): ReviewAgentRunnerPort {
  return {
    run: (graph) => {
      graphs.push(graph);
      const dimensions = graph.tasks.map(
        (task) => task.taskId.replace('review-', '') as ReviewDimension,
      );
      return Promise.resolve(outcomesByDimensions(dimensions));
    },
  };
}

function problemsPort(): ReviewProblemsPort & { published: Finding[][]; dismissed: string[] } {
  const published: Finding[][] = [];
  const dismissed: string[] = [];
  return {
    published,
    dismissed,
    publish: (findings) => published.push([...findings]),
    dismiss: (key) => dismissed.push(key),
    clear: () => {
      published.length = 0;
    },
  };
}

function fixRunPort(): ReviewFixRunPort & { sent: Finding[] } {
  const sent: Finding[] = [];
  return { sent, sendToFix: (candidate) => Promise.resolve(void sent.push(candidate)) };
}

function baseRequest(overrides: Partial<ReviewMyChangesRequest> = {}): ReviewMyChangesRequest {
  return { rootKey: 'workspace-0', runId: 'run-1', epochs, source: 'uncommitted', ...overrides };
}

describe('ReviewMyChangesService', () => {
  it('refuses a branch review with no base branch named', async () => {
    const service = new ReviewMyChangesService(
      diffPort({ diff, baseRef: 'HEAD' }),
      agentsPort(() => []),
      problemsPort(),
      fixRunPort(),
    );
    await expect(service.prepare(baseRequest({ source: 'branch' }))).rejects.toThrow('base branch');
  });

  it('prepares a cost preview before any reviewer runs, and runs nothing yet', async () => {
    const calls: unknown[] = [];
    const agents = agentsPort(() => {
      throw new Error('prepare must not run reviewers');
    });
    const service = new ReviewMyChangesService(
      diffPort({ diff, baseRef: 'HEAD' }, calls),
      agents,
      problemsPort(),
      fixRunPort(),
    );
    const prepared = await service.prepare(baseRequest());
    expect(calls).toHaveLength(1);
    expect(prepared.emptyReason).toBeUndefined();
    expect(prepared.changedPaths).toEqual(['src/auth.ts']);
    expect(prepared.dimensions).toEqual(['correctness', 'security', 'tests', 'performance']);
    expect(prepared.preview.changedFileCount).toBe(1);
    expect(prepared.preview.estimatedMaxTokens).toBeGreaterThan(0);
  });

  it('reports an empty diff as nothing to review, without a preview or a run', async () => {
    const service = new ReviewMyChangesService(
      diffPort({ diff: '', baseRef: 'HEAD' }),
      agentsPort(() => []),
      problemsPort(),
      fixRunPort(),
    );
    const prepared = await service.prepare(baseRequest());
    expect(prepared.emptyReason).toBe('empty-diff');
    expect(prepared.preview.estimatedMaxTokens).toBe(0);
    const result = await service.run(prepared, baseRequest());
    expect(result.findings).toEqual([]);
    expect(result.emptyReason).toBe('empty-diff');
  });

  it("REVIEW.md narrows the dimensions run, but can never add one back that wasn't requested", async () => {
    const service = new ReviewMyChangesService(
      diffPort({ diff, baseRef: 'HEAD' }),
      agentsPort(() => []),
      problemsPort(),
      fixRunPort(),
    );
    const prepared = await service.prepare(
      baseRequest({
        dimensions: ['correctness', 'security'],
        reviewGuidanceMarkdown: 'focus: security, performance',
      }),
    );
    expect(prepared.dimensions).toEqual(['security']);
    expect(prepared.guidanceNarrowed).toBe(true);
  });

  it('runs the reviewers prepare costed, verifies findings against the diff, and publishes them', async () => {
    const outcome: SubAgentOutcome = {
      taskId: 'review-correctness',
      status: 'succeeded',
      changedPaths: ['src/auth.ts'],
      tokens: 100,
      toolCalls: 2,
      artifacts: [],
      findings: [finding(), finding({ path: 'outside.ts', title: 'Out of scope' })],
    };
    const problems = problemsPort();
    const graphs: SubAgentGraph[] = [];
    const service = new ReviewMyChangesService(
      diffPort({ diff, baseRef: 'main' }),
      agentsPort(() => [outcome], graphs),
      problems,
      fixRunPort(),
    );
    const prepared = await service.prepare(baseRequest({ dimensions: ['correctness'] }));
    const result = await service.run(prepared, baseRequest({ dimensions: ['correctness'] }));

    expect(graphs).toHaveLength(1);
    const published = finding({ source: 'correctness' });
    expect(result.findings).toEqual([published]);
    expect(result.rejectedOutOfScope).toBe(1);
    expect(result.rejected.map((item) => item.path)).toEqual(['outside.ts']);
    expect(result.incomplete).toEqual([]);
    expect(problems.published).toEqual([[published]]);
  });

  it('caps every reviewer at reading and pins the model the user was shown', async () => {
    const graphs: SubAgentGraph[] = [];
    const service = new ReviewMyChangesService(
      diffPort({ diff, baseRef: 'HEAD' }),
      agentsPort(() => [], graphs),
      problemsPort(),
      fixRunPort(),
    );
    const prepared = await service.prepare(baseRequest());
    await service.run(
      prepared,
      baseRequest({ model: { provider: 'GEMINI', model: 'vendor/model-a' } }),
    );
    const tasks = graphs[0]?.tasks ?? [];
    expect(tasks).toHaveLength(4);
    for (const task of tasks) {
      expect(task.riskCeiling).toBe('R0');
      expect(task.writeSet).toEqual([]);
      expect(task.modelPolicy.allowedProviders).toEqual(['GEMINI']);
      expect(task.modelPolicy.allowedModels).toEqual(['GEMINI/vendor/model-a']);
    }
  });

  it.each([
    [
      'the model',
      { model: { provider: 'GEMINI', model: 'a' } },
      { routingMode: 'MANUAL_MODEL', provider: 'GEMINI', model: 'a' },
    ],
    [
      'the router mode',
      { routingMode: 'LOCAL_ONLY' as const },
      { routingMode: 'LOCAL_ONLY', provider: 'AUTO', model: 'AUTO' },
    ],
    ['nothing', {}, undefined],
  ])('pins %s the user was shown as the reviewers route', async (_name, shown, route) => {
    const run = vi.fn<ReviewAgentRunnerPort['run']>(() => Promise.resolve([]));
    const service = new ReviewMyChangesService(
      diffPort({ diff, baseRef: 'HEAD' }),
      { run },
      problemsPort(),
      fixRunPort(),
    );
    await service.run(await service.prepare(baseRequest()), baseRequest(shown));

    expect(run.mock.calls[0]?.[3]).toEqual(route);
  });

  it('counts two reviewers agreeing and names one that did not finish', async () => {
    const base = { changedPaths: [], tokens: 1, toolCalls: 1, artifacts: [] };
    const service = new ReviewMyChangesService(
      diffPort({ diff, baseRef: 'HEAD' }),
      agentsPort(() => [
        { ...base, taskId: 'review-correctness', status: 'succeeded', findings: [finding()] },
        { ...base, taskId: 'review-security', status: 'succeeded', findings: [finding()] },
        { ...base, taskId: 'review-tests', status: 'blocked', findings: [], blocker: 'no credit' },
      ]),
      problemsPort(),
      fixRunPort(),
    );
    const result = await service.run(await service.prepare(baseRequest()), baseRequest());
    expect(result.corroborated).toBe(1);
    expect(result.findings[0]?.confidence).toBe('medium');
    expect(result.incomplete).toEqual([{ taskId: 'review-tests', reason: 'no credit' }]);
  });

  it('replaces the findings of the review before it', async () => {
    const problems = problemsPort();
    const service = new ReviewMyChangesService(
      diffPort({ diff, baseRef: 'HEAD' }),
      agentsPort(() => []),
      problems,
      fixRunPort(),
    );
    problems.publish([finding({ title: 'Stale' })]);
    await service.run(await service.prepare(baseRequest()), baseRequest());
    expect(problems.published).toEqual([[]]);
  });

  it('keeps the shown findings when the review is cancelled', async () => {
    const problems = problemsPort();
    const controller = new AbortController();
    const service = new ReviewMyChangesService(
      diffPort({ diff, baseRef: 'HEAD' }),
      agentsPort(() => {
        controller.abort();
        return [];
      }),
      problems,
      fixRunPort(),
    );
    problems.publish([finding()]);
    const prepared = await service.prepare(baseRequest());
    await expect(service.run(prepared, baseRequest(), controller.signal)).rejects.toThrow();
    expect(problems.published).toEqual([[finding()]]);
  });

  it('says what was withheld even when nothing is left to review', async () => {
    const service = new ReviewMyChangesService(
      diffPort({ diff: '', baseRef: 'HEAD', withheldFiles: 2, truncated: true }),
      agentsPort(() => []),
      problemsPort(),
      fixRunPort(),
    );
    const { preview, emptyReason } = await service.prepare(baseRequest());
    expect(emptyReason).toBe('empty-diff');
    expect(preview).toMatchObject({ withheldFiles: 2, truncated: true });
  });

  it('dismisses a finding by its identity and sends one to a fix run', async () => {
    const problems = problemsPort();
    const fixRuns = fixRunPort();
    const service = new ReviewMyChangesService(
      diffPort({ diff, baseRef: 'HEAD' }),
      agentsPort(() => []),
      problems,
      fixRuns,
    );
    service.dismiss(finding());
    await service.sendToFix(finding());

    expect(problems.dismissed).toEqual(['src/auth.ts:3:null dereference']);
    expect(fixRuns.sent).toEqual([finding()]);
  });
});
