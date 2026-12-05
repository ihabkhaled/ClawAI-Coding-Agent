import { describe, expect, it } from 'vitest';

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
    expect(result.findings).toEqual([finding()]);
    expect(result.rejectedOutOfScope).toBe(1);
    expect(problems.published).toEqual([[finding()]]);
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
