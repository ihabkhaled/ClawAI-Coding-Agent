import type { GoalCheckCommand } from '../core/goal-check.types';
import type {
  SpecAnswerRefusal,
  SpecApprovalRefusal,
  SpecRecord,
  SpecStep,
  SpecStepStates,
  SpecTexts,
} from '../core/spec-document.types';
import type { SpecSource } from '../core/spec-prompts.types';
import type { SpecTask } from '../core/spec-tasks.types';
import type { GoalCheckResult, GoalTurnOutcome } from './goal-mode-runner.types';

/** One spec of one workspace folder. */
export interface SpecKey {
  readonly folderKey: string;
  readonly name: string;
}

export interface SpecFilesPort {
  /** The selected folder; undefined when there is none or it is not trusted. */
  folderKey(): string | undefined;
  names(folderKey: string): Promise<readonly string[]>;
  /** Rejects when a file is there but cannot be read whole. */
  read(key: SpecKey): Promise<SpecTexts>;
  /** Puts edits the user has not saved yet on disk, so that what is approved is what is stored. */
  save(key: SpecKey): Promise<void>;
  /** Asks the user; the text as they accepted it, or undefined when they did not. */
  write(
    key: SpecKey,
    step: SpecStep,
    text: string,
    summary: string,
    signal: AbortSignal,
  ): Promise<string | undefined>;
}

/** The user's own state. Nothing in the repository can write to it. */
export interface SpecApprovalsPort {
  read(key: SpecKey): SpecRecord;
  write(key: SpecKey, record: SpecRecord): Promise<void>;
}

export type SpecDraftAnswer =
  | { readonly kind: 'answered'; readonly text: string }
  | { readonly kind: 'failed' | 'no-answer' | 'not-read-only' | 'busy' };

export interface SpecAgentPort {
  /** A run that can read and cannot change anything. */
  draft(key: SpecKey, prompt: string, signal: AbortSignal): Promise<SpecDraftAnswer>;
  /** An ordinary run, in the mode and with the approvals the user has. */
  work(key: SpecKey, prompt: string, signal: AbortSignal): Promise<GoalTurnOutcome>;
  check(command: GoalCheckCommand, signal: AbortSignal): Promise<GoalCheckResult>;
  /** Whether the user's present mode lets a run change files at all. */
  canChangeFiles(): boolean;
}

export interface SpecServicePorts {
  readonly files: SpecFilesPort;
  readonly approvals: SpecApprovalsPort;
  readonly agent: SpecAgentPort;
  /** Asks the user whether a task no command can check is done. */
  readonly confirm: (task: SpecTask, question: string) => Promise<boolean>;
  /** The line shown on the approval of a file write. */
  readonly summary: (key: SpecKey, step: SpecStep, task?: SpecTask) => string;
  readonly boundary: () => string;
  /** ISO date without the time. */
  readonly today: () => string;
  /** Called after anything that can change what the Specs view shows. */
  readonly changed: () => void;
}

export interface SpecOverview {
  readonly key: SpecKey;
  readonly states: SpecStepStates;
  readonly tasks: readonly SpecTask[];
}

/** A spec whose files cannot be read is listed, not hidden. */
export interface UnreadableSpec {
  readonly key: SpecKey;
  readonly unreadable: true;
}

export type SpecOutcomeCode =
  | 'all-done'
  | 'already-done'
  | 'approved'
  | 'busy'
  | 'changed-meanwhile'
  | 'check-failed'
  | 'check-refused'
  | 'no-folder'
  | 'no-such-task'
  | 'not-approved'
  | 'not-confirmed'
  | 'not-written'
  | 'plan-mode'
  | 'stopped'
  | 'tick-edited'
  | 'ticked'
  | 'written'
  | `answer-${Exclude<SpecDraftAnswer['kind'], 'answered'> | SpecAnswerRefusal}`
  | `approval-${SpecApprovalRefusal}`
  | `run-${Exclude<GoalTurnOutcome, 'completed'>}`;

export interface SpecOutcome {
  readonly code: SpecOutcomeCode;
  readonly key?: SpecKey;
  readonly step?: SpecStep;
  readonly task?: SpecTask;
  /** What a failed check printed. */
  readonly detail?: string;
}

export interface SpecDraftRequest {
  readonly source?: SpecSource | undefined;
  readonly change?: string | undefined;
}
