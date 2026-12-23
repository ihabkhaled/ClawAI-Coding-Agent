import { newProblems } from './after-edit-checks';
import { MAX_REPAIR_ROUNDS, MAX_TRACKED_RUNS } from './after-edit-checks.constants';

import type { EditorProblem, FileOutcome, ProblemReading } from './after-edit-checks.types';

interface FileRecord {
  /** Errors that are not the agent's. Undefined while they are not known. */
  before: readonly EditorProblem[] | undefined;
  /** The agent's own errors, as last reported. */
  outstanding: readonly EditorProblem[];
  textHash: string | undefined;
  rounds: number;
  stopped: boolean;
}

/**
 * What each file looked like before a run first changed it.
 *
 * The comparison is with the start of the run and not with the previous edit:
 * by the second edit the errors of the first are already "there before", and
 * they would be forgiven instead of repaired.
 */
export class AfterEditLedger {
  private readonly runs = new Map<string, Map<string, FileRecord>>();

  isStopped(runId: string, file: string): boolean {
    return this.runs.get(runId)?.get(file)?.stopped === true;
  }

  /** Records the state just before an edit. */
  begin(runId: string, file: string, reading: ProblemReading): void {
    const files = this.filesOf(runId);
    const known = files.get(file);
    if (known === undefined) {
      files.set(file, {
        before: reading.checked ? reading.problems : undefined,
        outstanding: [],
        textHash: reading.textHash,
        rounds: 0,
        stopped: false,
      });
      return;
    }
    if (!reading.checked) return;
    if (known.before === undefined) {
      known.before = reading.problems;
      return;
    }
    // Somebody else changed the file since the agent's last edit, so an error
    // that was not reported then is theirs.
    if (reading.textHash === known.textHash) return;
    const foreign = newProblems([...known.before, ...known.outstanding], reading.problems);
    known.before = [...known.before, ...foreign];
  }

  /** Compares the state after an edit, and counts the round when something is broken. */
  settle(runId: string, file: string, path: string, reading: ProblemReading): FileOutcome {
    const record = this.runs.get(runId)?.get(file);
    if (record === undefined) return { path, status: 'not-checked', problems: [] };
    if (record.stopped) return { path, status: 'stopped', problems: [] };
    record.textHash = reading.textHash;
    if (!reading.checked || record.before === undefined) {
      return { path, status: 'not-checked', problems: [] };
    }
    const problems = newProblems(record.before, reading.problems);
    record.outstanding = problems;
    if (problems.length === 0) return { path, status: 'no-new-errors', problems };
    if (record.rounds >= MAX_REPAIR_ROUNDS) {
      record.stopped = true;
      return { path, status: 'stopped', problems: [], justStopped: true };
    }
    record.rounds += 1;
    return { path, status: 'new-errors', problems };
  }

  private filesOf(runId: string): Map<string, FileRecord> {
    const files = this.runs.get(runId) ?? new Map<string, FileRecord>();
    // Put back at the end, so a long run is not the oldest while it is still working.
    this.runs.delete(runId);
    this.runs.set(runId, files);
    const oldest = this.runs.keys().next().value;
    if (this.runs.size > MAX_TRACKED_RUNS && oldest !== undefined) this.runs.delete(oldest);
    return files;
  }
}
