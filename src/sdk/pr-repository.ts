import { z } from 'zod';

import {
  ISSUE_LIST_FIELDS,
  ISSUE_STATES,
  ISSUE_VIEW_FIELDS,
  RELEASE_LIST_FIELDS,
  RELEASE_TAG_PATTERN,
  RELEASE_VIEW_FIELDS,
  REPOSITORY_LIST_LIMIT,
  REPOSITORY_UNTRUSTED_NOTICE,
} from './pr-repository.constants';
import {
  deploymentSchema,
  deploymentStatusSchema,
  issueSchema,
  issueViewSchema,
  releaseSchema,
  releaseViewSchema,
} from './pr-repository.schema';
import { failureDetail, parseGhJson } from './pr-tool-gh';
import { PR_TOOL_NAME } from './pr-tool.constants';

import type { GhRunner, PrToolContext } from './pr-tool.types';

type Result = Record<string, unknown>;
type Args = Readonly<Record<string, unknown>>;

/** A positive whole number as an argument, or undefined when it was not given. */
function optionalId(args: Args, name: 'id' | 'number'): string | undefined {
  const value = args[name];
  if (value === undefined) return undefined;
  if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) return String(value);
  throw new Error(`${PR_TOOL_NAME}: "${name}" is a positive whole number.`);
}

/** Runs one read and answers `{ ok, [key]: value }`, or a refusal the model can act on. */
async function read<T>(
  run: GhRunner,
  ghArguments: readonly string[],
  answer: { readonly key: string; readonly schema: z.ZodType<T> },
  context: PrToolContext,
): Promise<Result> {
  const result = await run(ghArguments, context.workspace, context.signal);
  if (result.exitCode !== 0) {
    return { ok: false, detail: failureDetail(result, `gh ${ghArguments[0] ?? ''} failed`) };
  }
  const value = parseGhJson(answer.schema, result.stdout);
  if (value === undefined) return { ok: false, detail: `The ${answer.key} could not be read.` };
  return { ok: true, notice: REPOSITORY_UNTRUSTED_NOTICE, [answer.key]: value };
}

/** The latest issues, or one issue with its comments when `number` is given. */
export async function readIssues(
  run: GhRunner,
  args: Args,
  context: PrToolContext,
): Promise<Result> {
  const number = optionalId(args, 'number');
  if (number !== undefined) {
    return read(
      run,
      ['issue', 'view', number, '--json', ISSUE_VIEW_FIELDS],
      { key: 'issue', schema: issueViewSchema },
      context,
    );
  }
  const state = ISSUE_STATES.find((candidate) => candidate === (args.state ?? 'open'));
  if (state === undefined) {
    throw new Error(`${PR_TOOL_NAME}: "state" is ${ISSUE_STATES.join(', ')}.`);
  }
  const limit = String(REPOSITORY_LIST_LIMIT);
  return read(
    run,
    ['issue', 'list', '--state', state, '--limit', limit, '--json', ISSUE_LIST_FIELDS],
    { key: 'issues', schema: z.array(issueSchema).max(REPOSITORY_LIST_LIMIT) },
    context,
  );
}

/** The latest releases, or one release with its notes when `tag` is given. */
export async function readReleases(
  run: GhRunner,
  args: Args,
  context: PrToolContext,
): Promise<Result> {
  const { tag } = args;
  if (tag === undefined) {
    const limit = String(REPOSITORY_LIST_LIMIT);
    return read(
      run,
      ['release', 'list', '--limit', limit, '--json', RELEASE_LIST_FIELDS],
      { key: 'releases', schema: z.array(releaseSchema).max(REPOSITORY_LIST_LIMIT) },
      context,
    );
  }
  if (typeof tag !== 'string' || !RELEASE_TAG_PATTERN.test(tag)) {
    throw new Error(`${PR_TOOL_NAME}: "tag" is the tag of a release, as "releases" reports it.`);
  }
  return read(
    run,
    ['release', 'view', tag, '--json', RELEASE_VIEW_FIELDS],
    { key: 'release', schema: releaseViewSchema },
    context,
  );
}

/**
 * The latest deployments, or the statuses of one when `id` is given.
 *
 * `gh` has no command for them, so this is its API call: the method is pinned to
 * GET, and `{owner}/{repo}` is filled in by `gh` from the workspace repository.
 */
export async function readDeployments(
  run: GhRunner,
  args: Args,
  context: PrToolContext,
): Promise<Result> {
  const id = optionalId(args, 'id');
  const page = `?per_page=${String(REPOSITORY_LIST_LIMIT)}`;
  const base = ['api', '--method', 'GET'];
  if (id === undefined) {
    return read(
      run,
      [...base, `repos/{owner}/{repo}/deployments${page}`],
      { key: 'deployments', schema: z.array(deploymentSchema).max(REPOSITORY_LIST_LIMIT) },
      context,
    );
  }
  return read(
    run,
    [...base, `repos/{owner}/{repo}/deployments/${id}/statuses${page}`],
    { key: 'statuses', schema: z.array(deploymentStatusSchema).max(REPOSITORY_LIST_LIMIT) },
    context,
  );
}
