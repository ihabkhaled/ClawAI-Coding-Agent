import { buildAfterEditReport } from '../core/after-edit-checks';
import { MAX_CHECKED_FILES } from '../core/after-edit-checks.constants';
import { AfterEditLedger } from '../core/after-edit-ledger';

import {
  AFTER_EDIT_WAIT_MS,
  BEFORE_EDIT_WAIT_MS,
  FORMAT_BUDGET_MS,
} from './after-edit-service.constants';

import type {
  AfterEditReport,
  AfterEditTarget,
  FileOutcome,
  ProblemReading,
  WrittenFile,
} from '../core/after-edit-checks.types';
import type {
  AfterEditDependencies,
  AfterEditPort,
  AfterEditWatch,
} from './after-edit-service.types';

/** A notebook on disk is JSON; its cells are not what a problem list or a formatter sees. */
const NOTEBOOK = /\.ipynb$/iu;

const keyOf = (target: AfterEditTarget): string => JSON.stringify([target.root, target.path]);

/**
 * Looks at what an edit did to a file: which errors it added, and how the
 * user's formatter would write it.
 *
 * It only ever adds to an edit that already happened, so nothing here throws.
 */
export class AfterEditService implements AfterEditPort {
  private readonly ledger = new AfterEditLedger();

  constructor(private readonly dependencies: AfterEditDependencies) {}

  async watch(
    targets: readonly AfterEditTarget[],
    runId: string,
    signal?: AbortSignal,
  ): Promise<AfterEditWatch | undefined> {
    const { checksProblems, isTrusted } = this.dependencies;
    if (!isTrusted() || !checksProblems()) return undefined;
    const watched = targets
      .filter((target) => !NOTEBOOK.test(target.path))
      .slice(0, MAX_CHECKED_FILES);
    if (watched.length === 0) return undefined;
    await Promise.all(
      watched
        .filter((target) => !this.ledger.isStopped(runId, keyOf(target)))
        .map(async (target) => {
          const reading: ProblemReading = target.created
            ? { checked: true, problems: [] }
            : await this.read(target, BEFORE_EDIT_WAIT_MS, signal);
          this.ledger.begin(runId, keyOf(target), reading);
        }),
    );
    return { finish: (finishSignal) => this.finish(watched, runId, finishSignal ?? signal) };
  }

  async format(
    files: readonly WrittenFile[],
    signal?: AbortSignal,
  ): Promise<ReadonlyMap<number, string>> {
    const { formatter, formatsFiles, isTrusted } = this.dependencies;
    const formatted = new Map<number, string>();
    if (!isTrusted() || !formatsFiles()) return formatted;
    const now = this.dependencies.now ?? Date.now;
    const deadline = now() + FORMAT_BUDGET_MS;
    for (const [index, file] of files.entries()) {
      if (signal?.aborted === true || now() >= deadline) break;
      if (NOTEBOOK.test(file.path)) continue;
      try {
        const text = await formatter.format(file, signal);
        if (text !== undefined) formatted.set(index, text);
      } catch {
        // A formatter that fails leaves the file as the agent wrote it.
      }
    }
    return formatted;
  }

  private async finish(
    watched: readonly AfterEditTarget[],
    runId: string,
    signal: AbortSignal | undefined,
  ): Promise<AfterEditReport | undefined> {
    const outcomes = await Promise.all(
      watched.map(async (target): Promise<FileOutcome> => {
        const key = keyOf(target);
        if (this.ledger.isStopped(runId, key)) {
          return { path: target.path, status: 'stopped', problems: [] };
        }
        const reading = await this.read(target, AFTER_EDIT_WAIT_MS, signal);
        return this.ledger.settle(runId, key, target.path, reading);
      }),
    );
    const stopped = outcomes.filter((outcome) => outcome.justStopped === true);
    if (stopped.length > 0) this.dependencies.stopped(stopped.map((outcome) => outcome.path));
    return buildAfterEditReport(outcomes);
  }

  private async read(
    target: AfterEditTarget,
    limitMs: number,
    signal: AbortSignal | undefined,
  ): Promise<ProblemReading> {
    try {
      return await this.dependencies.problems.read(target, limitMs, signal);
    } catch {
      return { checked: false, problems: [] };
    }
  }
}
