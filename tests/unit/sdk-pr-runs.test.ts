import { describe, expect, it } from 'vitest';

import { createPrTool } from '../../src/sdk/pr-tool';
import { PR_TOOL_NAME } from '../../src/sdk/pr-tool.constants';
import { prToolkit } from '../../src/sdk/pr-toolkit';
import { assemble } from '../helpers/fake-secrets';

import type { GhRunner } from '../../src/sdk/pr-tool.types';
import type { AgentPermissions } from '../../src/sdk/workspace-toolkit.types';

const CONTEXT = { workspace: process.cwd() };
const SHA = 'c'.repeat(40);
const ESCAPE = String.fromCharCode(27);

/** A fake gh that answers every call the same way and records each argument list. */
function gh(stdout: string, exitCode = 0, stderr = '') {
  const calls: (readonly string[])[] = [];
  const run: GhRunner = (args) => {
    calls.push(args);
    return Promise.resolve({ exitCode, stdout, stderr, timedOut: false, aborted: false });
  };
  return { calls, tool: createPrTool(run) };
}

const runRow = (overrides: Record<string, unknown> = {}) => ({
  databaseId: 46221285308,
  workflowName: 'CI',
  displayTitle: 'fix: a thing',
  status: 'completed',
  conclusion: 'failure',
  headBranch: 'main',
  headSha: SHA,
  event: 'push',
  createdAt: '2026-11-29T03:35:00Z',
  secretField: 'not asked for',
  ...overrides,
});

describe('listing GitHub Actions runs', () => {
  it('asks for a fixed list of fields and at most 20 runs', async () => {
    const { calls, tool } = gh(JSON.stringify([runRow({ displayTitle: 't'.repeat(900) })]));

    const result = await tool.execute('runs', {}, CONTEXT);

    expect(calls).toEqual([
      [
        'run',
        'list',
        '--limit',
        '20',
        '--json',
        'databaseId,workflowName,displayTitle,status,conclusion,headBranch,headSha,event,createdAt',
      ],
    ]);
    const [first] = result.runs as Record<string, unknown>[];
    expect(first).toMatchObject({
      id: 46221285308,
      workflow: 'CI',
      conclusion: 'failure',
      commit: SHA,
    });
    expect(String(first?.title).length).toBeLessThanOrEqual(200);
    expect(first).not.toHaveProperty('secretField');
    expect(String(result.notice)).toMatch(/data/iu);
  });

  it('narrows to a branch and to an exact commit', async () => {
    const { calls, tool } = gh('[]');

    await tool.execute('runs', { branch: 'feature/a-1', commit: SHA }, CONTEXT);

    expect(calls[0]?.slice(2, 6)).toEqual([
      '--branch=feature/a-1',
      `--commit=${SHA}`,
      '--limit',
      '20',
    ]);
  });

  it.each([
    [{ branch: '--repo=evil/other' }],
    [{ branch: '-R' }],
    [{ branch: 'a b' }],
    [{ branch: 'x'.repeat(300) }],
    [{ branch: 7 }],
    [{ commit: 'abc123' }],
    [{ commit: `${SHA} --repo=x` }],
    [{ commit: SHA.toUpperCase().replace('C', 'G') }],
  ])('refuses %j before running anything', async (args) => {
    const { calls, tool } = gh('[]');

    await expect(tool.execute('runs', args, CONTEXT)).rejects.toThrow(PR_TOOL_NAME);

    expect(calls).toEqual([]);
  });

  it('reports a gh failure without inventing runs', async () => {
    const { tool } = gh('', 1, 'HTTP 401: Bad credentials');

    await expect(tool.execute('runs', {}, CONTEXT)).resolves.toMatchObject({
      ok: false,
      detail: expect.stringContaining('401'),
    });
  });

  it('says so when gh answers with something else', async () => {
    const { tool } = gh('<html>');

    await expect(tool.execute('runs', {}, CONTEXT)).resolves.toMatchObject({ ok: false });
  });
});

describe('reading one run', () => {
  it('returns the jobs and names the steps that failed', async () => {
    const { calls, tool } = gh(
      JSON.stringify({
        ...runRow(),
        jobs: [
          {
            name: 'Unit',
            status: 'completed',
            conclusion: 'failure',
            steps: [
              { name: 'checkout', conclusion: 'success' },
              { name: 'run tests', conclusion: 'failure' },
            ],
          },
          { name: 'Build', status: 'completed', conclusion: 'success', steps: [] },
        ],
      }),
    );

    const result = await tool.execute('jobs', { id: 46221285308 }, CONTEXT);

    expect(calls[0]?.slice(0, 3)).toEqual(['run', 'view', '46221285308']);
    expect(result.jobs).toEqual([
      { name: 'Unit', status: 'completed', conclusion: 'failure', failedSteps: ['run tests'] },
      { name: 'Build', status: 'completed', conclusion: 'success', failedSteps: [] },
    ]);
  });

  it.each([[0], [-1], [1.5], ['5'], ['1 --repo=x'], [Number.MAX_SAFE_INTEGER + 10], [undefined]])(
    'refuses the id %s for the run and for its logs',
    async (id) => {
      const { calls, tool } = gh('{}');

      await expect(tool.execute('jobs', { id }, CONTEXT)).rejects.toThrow(/"id"/u);
      await expect(tool.execute('logs', { id }, CONTEXT)).rejects.toThrow(/"id"/u);

      expect(calls).toEqual([]);
    },
  );
});

describe('reading the logs of failed steps', () => {
  it('keeps the end, drops colour codes, hides secrets and marks it as data', async () => {
    const secret = assemble('ghp_', 'a1B2c3D4e5F6g7H8i9J0', 'k1L2m3N4o5P6');
    const log = `${'setup line\n'.repeat(5_000)}${ESCAPE}[31mAssertionError${ESCAPE}[0m token=${secret}\n`;
    const { calls, tool } = gh(log);

    const result = await tool.execute('logs', { id: 12 }, CONTEXT);

    expect(calls[0]).toEqual(['run', 'view', '12', '--log-failed']);
    const text = String(result.log);
    expect(text.length).toBeLessThanOrEqual(12_001);
    expect(text).toContain('AssertionError');
    expect(text).not.toContain(ESCAPE);
    expect(text).not.toContain(secret);
    expect(String(result.notice)).toMatch(/data/iu);
  });
});

describe('who may read runs', () => {
  const permissions: AgentPermissions = { allow: ['http'] };
  const allowed = async (operation: string, grant = permissions): Promise<boolean> => {
    const { authorize } = prToolkit(process.cwd(), grant);
    const call = { toolName: PR_TOOL_NAME, operation, arguments: {} };
    return (await authorize?.(call)) === true;
  };

  it('needs the http grant only, like viewing a pull request', async () => {
    for (const operation of ['runs', 'jobs', 'logs']) {
      await expect(allowed(operation)).resolves.toBe(true);
      await expect(allowed(operation, { allow: ['read'] })).resolves.toBe(false);
    }
  });

  it('offers no way to re-run or cancel a run', async () => {
    const [first] = prToolkit(process.cwd(), { allow: ['http', 'http-write'] }).definitions;
    const definition = first as { operations: string[] };

    expect(definition.operations).toEqual(expect.arrayContaining(['view', 'runs', 'jobs', 'logs']));
    expect(definition.operations).not.toEqual(expect.arrayContaining(['rerun']));
    await expect(allowed('rerun', { allow: ['http', 'http-write'] })).resolves.toBe(false);
    await expect(createPrTool().execute('rerun', { id: 1 }, CONTEXT)).rejects.toThrow(
      /not available/u,
    );
  });
});
