import { z } from 'zod';

import {
  actionsJobId,
  ciCheckRunPageSchema,
  ciStatusPageSchema,
  cleanCiLog,
  isPlainBranch,
  readCiChecks,
} from '../core/ci-watch';
import {
  CI_COMMIT_PATTERN,
  CI_WATCH_CHECK_PAGE_SIZE,
  CI_WATCH_CHECK_PAGES,
  CI_WATCH_MAX_JOB_LOGS,
} from '../core/ci-watch.constants';
import { tailOf } from '../core/pull-request';

import { runPullRequestCommand } from './pull-request-command';

import type { CiCheckRun } from '../core/ci-watch';
import type { CiChange, CiCheckReading, CiWatchTarget } from '../core/ci-watch.types';
import type { PullRequestCheck } from '../core/pull-request.types';
import type { CiCheckout, CiHead, CiWatchSource } from './ci-watch-service.types';

const RUNS_FIELDS =
  '{total: .total_count, runs: [.check_runs[] | {name, status, conclusion, html_url}]}';
const STATUS_FIELDS =
  '{total: .total_count, statuses: [.statuses[] | {context, state, target_url}]}';
const HEAD_FIELDS = 'state,headRefName,headRefOid,isCrossRepository';
/** Neither diff runs the repository's own diff programs or text converters. */
const DIFF = ['diff', '--no-ext-diff', '--no-textconv', '--no-color', '--no-renames'];

const pullRequestHeadSchema = z.object({
  state: z.string(),
  headRefName: z.string().refine(isPlainBranch),
  headRefOid: z.string().regex(CI_COMMIT_PATTERN),
  isCrossRepository: z.boolean(),
});

function commitId(value: string): string {
  if (!CI_COMMIT_PATTERN.test(value)) throw new Error('This is not a full commit id.');
  return value;
}

/**
 * The watch's reads, through the developer's own `gh` sign-in and `git`.
 *
 * Fixed argument lists, no shell, and nothing here changes anything. An answer
 * that is refused, cut short or not the expected shape is an error, never a pass.
 */
export class GhCiWatchSource implements CiWatchSource {
  constructor(private readonly run: typeof runPullRequestCommand = runPullRequestCommand) {}

  async head(cwd: string, target: CiWatchTarget, signal: AbortSignal): Promise<CiHead> {
    if (target.kind === 'branch') return this.branchHead(cwd, target.branch, signal);
    const args = ['pr', 'view', String(target.number), '--json', HEAD_FIELDS];
    const pr = pullRequestHeadSchema.parse(JSON.parse(await this.read('gh', args, cwd, signal)));
    return {
      branch: pr.headRefName,
      commit: pr.headRefOid,
      open: pr.state === 'OPEN' && !pr.isCrossRepository,
    };
  }

  async checks(cwd: string, commit: string, signal: AbortSignal): Promise<CiCheckReading> {
    const path = `repos/{owner}/{repo}/commits/${commitId(commit)}`;
    const size = String(CI_WATCH_CHECK_PAGE_SIZE);
    const runs: CiCheckRun[] = [];
    let total = 0;
    for (let page = 1; page <= CI_WATCH_CHECK_PAGES; page += 1) {
      const url = `${path}/check-runs?per_page=${size}&page=${String(page)}`;
      const answer = ciCheckRunPageSchema.parse(await this.api(url, RUNS_FIELDS, cwd, signal));
      runs.push(...answer.runs);
      total = answer.total;
      if (runs.length >= total || answer.runs.length === 0) break;
    }
    const status = ciStatusPageSchema.parse(
      await this.api(`${path}/status?per_page=${size}`, STATUS_FIELDS, cwd, signal),
    );
    if (runs.length < total || status.statuses.length < status.total) {
      throw new Error('This commit has more checks than can be read.');
    }
    return readCiChecks(runs, status.statuses);
  }

  async logs(
    cwd: string,
    failing: readonly PullRequestCheck[],
    signal: AbortSignal,
  ): Promise<string> {
    const logs: string[] = [];
    const jobs = new Set(failing.map((check) => actionsJobId(check.link)));
    jobs.delete(undefined);
    for (const job of [...jobs].slice(0, CI_WATCH_MAX_JOB_LOGS)) {
      const args = ['run', 'view', '--job', job ?? '', '--log-failed'];
      const result = await this.run('gh', args, cwd, signal);
      signal.throwIfAborted();
      // A log that is gone costs its text, not the fix run: the check names remain.
      const log = result.exitCode === 0 ? cleanCiLog(result.stdout) : '';
      if (log.length > 0) logs.push(log);
    }
    return logs.join('\n\n');
  }

  async checkout(cwd: string, signal: AbortSignal): Promise<CiCheckout> {
    const branch = await this.read('git', ['branch', '--show-current'], cwd, signal);
    const commit = await this.read('git', ['rev-parse', 'HEAD'], cwd, signal);
    const changed = await this.read('git', ['status', '--porcelain'], cwd, signal);
    return { branch: branch.trim(), commit: commit.trim(), clean: changed.trim().length === 0 };
  }

  async changes(cwd: string, from: string, to: string, signal: AbortSignal): Promise<CiChange> {
    const range = [commitId(from), commitId(to), '--'];
    const names = await this.read('git', [...DIFF, '--name-status', '-z', ...range], cwd, signal);
    const patch = await this.read('git', [...DIFF, '--unified=0', ...range], cwd, signal);
    // With renames off, `-z` prints strict pairs: a status letter, then its path.
    const fields = names.split('\0');
    const paths: string[] = [];
    const deletedPaths: string[] = [];
    for (let index = 0; index + 1 < fields.length; index += 2) {
      const path = fields[index + 1] ?? '';
      paths.push(path);
      if (fields[index] === 'D') deletedPaths.push(path);
    }
    const lines = patch.split('\n');
    return {
      paths,
      deletedPaths,
      addedLines: lines.filter((line) => line.startsWith('+')),
      removedLines: lines.filter((line) => line.startsWith('-')),
    };
  }

  private async branchHead(cwd: string, branch: string, signal: AbortSignal): Promise<CiHead> {
    if (!isPlainBranch(branch)) throw new Error('This is not a plain branch name.');
    const args = ['api', `repos/{owner}/{repo}/git/ref/heads/${branch}`, '--jq', '.object.sha'];
    const answer = await this.read('gh', args, cwd, signal);
    return { branch, commit: commitId(answer.trim()), open: true };
  }

  private async api(
    path: string,
    fields: string,
    cwd: string,
    signal: AbortSignal,
  ): Promise<unknown> {
    return JSON.parse(await this.read('gh', ['api', path, '--jq', fields], cwd, signal));
  }

  private async read(
    executable: 'gh' | 'git',
    args: readonly string[],
    cwd: string,
    signal: AbortSignal,
  ): Promise<string> {
    const result = await this.run(executable, args, cwd, signal);
    signal.throwIfAborted();
    if (result.exitCode !== 0 || result.timedOut || result.truncated) {
      throw new Error(tailOf(result.stderr || `${executable} gave no complete answer`, 1_000));
    }
    return result.stdout;
  }
}
