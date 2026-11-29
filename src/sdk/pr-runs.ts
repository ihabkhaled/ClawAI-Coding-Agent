import { z } from 'zod';

import { tailOf } from '../core/pull-request';
import { redactText } from '../core/redaction';

import { stripTerminalCodes } from './git-tools-run';
import {
  ACTIONS_BRANCH_PATTERN,
  ACTIONS_COMMIT_PATTERN,
  ACTIONS_FAILED_STEP_LIMIT,
  ACTIONS_JOB_LIMIT,
  ACTIONS_LOG_CHARS,
  ACTIONS_RUN_FIELDS,
  ACTIONS_RUN_LIMIT,
  ACTIONS_RUN_VIEW_FIELDS,
  ACTIONS_UNTRUSTED_NOTICE,
} from './pr-runs.constants';
import { actionsJobSchema, actionsRunSchema } from './pr-runs.schema';
import { failureDetail } from './pr-tool-gh';
import { PR_TOOL_NAME } from './pr-tool.constants';

import type { GitRunResult } from './git-tools.types';
import type { GhRunner, PrToolContext } from './pr-tool.types';

type Result = Record<string, unknown>;
type Args = Readonly<Record<string, unknown>>;

function runId(args: Args): string {
  const value = args.id;
  if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) return String(value);
  throw new Error(`${PR_TOOL_NAME}: "id" is the whole-number id of a run, as "runs" reports it.`);
}

/** `--name=value` for a filter that was given, after checking it cannot be anything else. */
function filter(name: 'branch' | 'commit', value: unknown, pattern: RegExp): string[] {
  if (value === undefined) return [];
  if (typeof value === 'string' && pattern.test(value)) return [`--${name}=${value}`];
  const shape = name === 'commit' ? 'a full 40-character commit id' : 'a branch name';
  throw new Error(`${PR_TOOL_NAME}: "${name}" is ${shape}.`);
}

function refused(result: GitRunResult, fallback: string): Result {
  return { ok: false, detail: failureDetail(result, fallback) };
}

/** What `gh` printed, as the expected shape; `undefined` when it is something else. */
function parsed<T>(schema: z.ZodType<T>, stdout: string): T | undefined {
  try {
    return schema.safeParse(JSON.parse(stdout)).data;
  } catch {
    return undefined;
  }
}

/** The latest Actions runs of the workspace's repository, optionally for one branch or commit. */
export async function listRuns(run: GhRunner, args: Args, context: PrToolContext): Promise<Result> {
  const filters = [
    ...filter('branch', args.branch, ACTIONS_BRANCH_PATTERN),
    ...filter('commit', args.commit, ACTIONS_COMMIT_PATTERN),
  ];
  const result = await run(
    ['run', 'list', ...filters, '--limit', String(ACTIONS_RUN_LIMIT), '--json', ACTIONS_RUN_FIELDS],
    context.workspace,
    context.signal,
  );
  if (result.exitCode !== 0) return refused(result, 'gh run list failed');
  const runs = parsed(z.array(actionsRunSchema).max(ACTIONS_RUN_LIMIT), result.stdout);
  if (runs === undefined) return { ok: false, detail: 'The list of runs could not be read.' };
  return { ok: true, runs, notice: ACTIONS_UNTRUSTED_NOTICE };
}

/** One run with its jobs and the names of the steps that failed. */
export async function viewRun(run: GhRunner, args: Args, context: PrToolContext): Promise<Result> {
  const id = runId(args);
  const result = await run(
    ['run', 'view', id, '--json', ACTIONS_RUN_VIEW_FIELDS],
    context.workspace,
    context.signal,
  );
  if (result.exitCode !== 0) return refused(result, 'gh run view failed');
  const found = parsed(
    z.looseObject({ jobs: z.array(actionsJobSchema(ACTIONS_FAILED_STEP_LIMIT)) }),
    result.stdout,
  );
  const summary = parsed(actionsRunSchema, result.stdout);
  if (found === undefined || summary === undefined) {
    return { ok: false, detail: `Run ${id} could not be read.` };
  }
  return {
    ok: true,
    run: summary,
    jobs: found.jobs.slice(0, ACTIONS_JOB_LIMIT),
    notice: ACTIONS_UNTRUSTED_NOTICE,
  };
}

/** The end of the logs of the steps that failed: redacted, bounded, without colour codes. */
export async function failedLogs(
  run: GhRunner,
  args: Args,
  context: PrToolContext,
): Promise<Result> {
  const id = runId(args);
  const result = await run(['run', 'view', id, '--log-failed'], context.workspace, context.signal);
  if (result.exitCode !== 0) return refused(result, 'gh run view --log-failed failed');
  const log = tailOf(redactText(stripTerminalCodes(result.stdout)), ACTIONS_LOG_CHARS);
  return { ok: true, id: Number(id), log, notice: ACTIONS_UNTRUSTED_NOTICE };
}
