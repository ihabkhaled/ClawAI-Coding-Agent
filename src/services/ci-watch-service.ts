import { ciFailureSignature, ciVerdict, composeCiFixPrompt, weakensChecks } from '../core/ci-watch';
import { CI_WATCH_POLICY } from '../core/ci-watch.constants';
import { nextPollDelay } from '../core/pull-request';

import type { CiCheckReading, CiWatchEnd } from '../core/ci-watch.types';
import type {
  CiHead,
  CiWatchDependencies,
  CiWatchPolicy,
  CiWatchRequest,
  CiWatchResult,
  CiWatchRun,
} from './ci-watch-service.types';

/**
 * Watches the checks of one exact commit, starts a fix run when they fail, and
 * watches the commit that run pushed, until they pass or a limit is reached.
 *
 * Every step is about a commit id, never "the branch": a result is reported
 * only if the branch still points at the commit it was read for. It never
 * pushes, merges or edits; the fix run does, through the ordinary approvals.
 */
export class CiWatchService {
  private readonly policy: CiWatchPolicy;

  constructor(private readonly dependencies: CiWatchDependencies) {
    this.policy = dependencies.policy ?? CI_WATCH_POLICY;
  }

  /** Never rejects: every way a watch can finish is a result. */
  async run(request: CiWatchRequest, stop: AbortSignal): Promise<CiWatchResult> {
    const controller = new AbortController();
    const clock = { expired: false };
    const deadline = this.dependencies.timers.set(() => {
      clock.expired = true;
      controller.abort();
    }, request.timeLimitMs);
    const stopped = (): void => {
      controller.abort();
    };
    stop.addEventListener('abort', stopped, { once: true });
    if (stop.aborted) stopped();
    const run: CiWatchRun = {
      request,
      signal: controller.signal,
      attempts: 0,
      head: undefined,
      signature: undefined,
    };
    try {
      return this.result(run, await this.watch(run));
    } catch (error: unknown) {
      if (clock.expired) return this.result(run, 'time-limit');
      if (stop.aborted) return this.result(run, 'stopped');
      return { ...this.result(run, 'errored'), error };
    } finally {
      this.dependencies.timers.clear(deadline);
      stop.removeEventListener('abort', stopped);
    }
  }

  private async watch(run: CiWatchRun): Promise<CiWatchEnd> {
    run.signal.throwIfAborted();
    let head = await this.readHead(run);
    for (;;) {
      run.head = head;
      if (!head.open) return 'not-open';
      this.dependencies.status({ phase: 'waiting' });
      const reading = await this.settledChecks(run, head.commit);
      if (reading === undefined) return 'no-checks';
      if ((await this.readHead(run)).commit !== head.commit) return 'head-moved';
      if (ciVerdict(reading) === 'passed') return 'passed';
      const next = await this.fix(run, head, reading);
      if (typeof next === 'string') return next;
      head = next;
    }
  }

  /** The checks once all have finished; undefined when the commit never got any that count. */
  private async settledChecks(
    run: CiWatchRun,
    commit: string,
  ): Promise<CiCheckReading | undefined> {
    let empty = 0;
    let errors = 0;
    let passedTotal = -1;
    for (let poll = 0; ; poll += 1) {
      const reading = await this.readChecks(run, commit);
      if (reading instanceof Error) {
        errors += 1;
        if (errors >= this.policy.maxConsecutiveErrors) throw reading;
      } else {
        errors = 0;
        const verdict = ciVerdict(reading);
        if (verdict === 'failed') return reading;
        // A pass counts when it is seen twice with the same checks: right after
        // a push the quick checks can be green before the slow ones are listed.
        if (verdict === 'passed' && passedTotal === reading.summary.total) return reading;
        passedTotal = verdict === 'passed' ? reading.summary.total : -1;
        empty = verdict === 'none' ? empty + 1 : 0;
        if (empty >= this.policy.maxEmptyPolls) return undefined;
      }
      await this.sleep(nextPollDelay(poll, this.policy), run.signal);
    }
  }

  private async readChecks(run: CiWatchRun, commit: string): Promise<CiCheckReading | Error> {
    try {
      return await this.dependencies.source.checks(run.request.cwd, commit, run.signal);
    } catch (error: unknown) {
      run.signal.throwIfAborted();
      return error instanceof Error ? error : new Error(String(error));
    }
  }

  /** One fix run. The new head when it pushed a commit worth watching, else why not. */
  private async fix(
    run: CiWatchRun,
    head: CiHead,
    reading: CiCheckReading,
  ): Promise<CiHead | CiWatchEnd> {
    const { cwd, maxAttempts } = run.request;
    const { failing } = reading.summary;
    const logs = await this.dependencies.source.logs(cwd, failing, run.signal);
    const signature = ciFailureSignature(failing, logs);
    if (signature === run.signature) return 'same-failure';
    run.signature = signature;
    if (run.attempts >= maxAttempts) return 'attempt-limit';
    const blocked = await this.fixBlocker(run, head);
    if (blocked !== undefined) return blocked;
    run.attempts += 1;
    this.dependencies.status({ phase: 'fixing', attempt: run.attempts });
    await this.dependencies.fix(
      composeCiFixPrompt({ branch: head.branch, commit: head.commit, failing, logs }),
      run.signal,
    );
    run.signal.throwIfAborted();
    return this.pushedHead(run, head);
  }

  /** The run edits this checkout, so it has to be the failing commit and nothing else. */
  private async fixBlocker(run: CiWatchRun, head: CiHead): Promise<CiWatchEnd | undefined> {
    const { cwd } = run.request;
    if (!this.dependencies.canFix(cwd)) return 'not-ready';
    const checkout = await this.dependencies.source.checkout(cwd, run.signal);
    if (checkout.branch !== head.branch || checkout.commit !== head.commit) {
      return 'not-checked-out';
    }
    return checkout.clean ? undefined : 'uncommitted-changes';
  }

  private async pushedHead(run: CiWatchRun, before: CiHead): Promise<CiHead | CiWatchEnd> {
    const { source } = this.dependencies;
    const { cwd } = run.request;
    const checkout = await source.checkout(cwd, run.signal);
    let head = await this.readHead(run);
    if (checkout.commit !== before.commit) {
      for (let retry = 0; retry < this.policy.headRetries; retry += 1) {
        if (head.commit !== before.commit) break;
        await this.sleep(this.policy.headRetryDelayMs, run.signal);
        head = await this.readHead(run);
      }
    }
    if (head.commit === before.commit) return 'no-new-commit';
    if (head.commit !== checkout.commit) return 'head-moved';
    const change = await source.changes(cwd, before.commit, head.commit, run.signal);
    run.head = head;
    return weakensChecks(change) ? 'guard-changed' : head;
  }

  private readHead(run: CiWatchRun): Promise<CiHead> {
    return this.dependencies.source.head(run.request.cwd, run.request.target, run.signal);
  }

  private result(run: CiWatchRun, end: CiWatchEnd): CiWatchResult {
    return {
      end,
      attempts: run.attempts,
      ...(run.head === undefined ? {} : { commit: run.head.commit }),
    };
  }

  private sleep(delayMs: number, signal: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
      const stopped = (): void => {
        this.dependencies.timers.clear(handle);
        reject(new Error('The CI watch was stopped.'));
      };
      const handle = this.dependencies.timers.set(() => {
        signal.removeEventListener('abort', stopped);
        resolve();
      }, delayMs);
      if (signal.aborted) stopped();
      else signal.addEventListener('abort', stopped, { once: true });
    });
  }
}
