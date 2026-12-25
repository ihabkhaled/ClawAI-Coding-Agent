import { randomUUID } from 'node:crypto';

import { goalTurnPrompt, parseGoalCheckCommand } from '../core/goal-check';
import {
  advanceGoalSpendMeter,
  goalSpentMicroUsd,
  goalSpendUnpricedTokens,
  startGoalSpendMeter,
} from '../core/goal-spend';
import { openChecks } from '../core/run-goal';

import { GoalModeService } from './goal-mode-service';
import {
  GOAL_MAX_FAILED_SPEND_READS,
  GOAL_MAX_FAILED_TURNS,
  GOAL_SPEND_POLL_MS,
} from './goal-mode.constants';

import type { GoalCheckCommand, GoalCheckFailure, GoalCheckInput } from '../core/goal-check.types';
import type { GoalLoopDecision } from '../core/goal-loop.types';
import type { GoalSpendMeter } from '../core/goal-spend.types';
import type {
  GoalConversation,
  GoalEndReason,
  GoalInterrupt,
  GoalModeRunnerPorts,
  GoalModeView,
  GoalOrigin,
  GoalPhase,
  GoalRunRequest,
  GoalRunStart,
} from './goal-mode-runner.types';

interface PersonAnswer {
  readonly passed: boolean;
  readonly note: string;
}

interface HeldCheck extends GoalCheckInput {
  readonly id: string;
  /** Absent for a check the user answers. */
  readonly command?: GoalCheckCommand;
}

interface ActiveGoal {
  readonly runId: string;
  readonly statement: string;
  readonly checks: readonly HeldCheck[];
  readonly origin: GoalOrigin;
  readonly startedAtMs: number;
  readonly controller: AbortController;
  interrupt?: GoalInterrupt;
  meter?: GoalSpendMeter;
  /** Spend readings that failed in a row; one that works starts the count again. */
  unreadReads?: number;
  answer?: (answer: PersonAnswer) => void;
  phase: GoalPhase;
}

/** Settles with the work, or rejects the moment the goal is interrupted. */
async function untilAborted<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  let release: () => void = () => undefined;
  const aborted = new Promise<never>((_resolve, reject) => {
    const onAbort = (): void => {
      reject(new Error('Goal mode was interrupted'));
    };
    if (signal.aborted) onAbort();
    signal.addEventListener('abort', onAbort, { once: true });
    release = () => {
      signal.removeEventListener('abort', onAbort);
    };
  });
  try {
    return await Promise.race([work, aborted]);
  } finally {
    release();
  }
}

function endOf(decision: GoalLoopDecision): GoalEndReason | undefined {
  if (decision.outcome === 'continue') return undefined;
  if (decision.outcome === 'stop-met') return 'met';
  return decision.outcome === 'stop-budget' ? decision.exhausted : 'stopped';
}

/** The commands the host will run, or `undefined` when one of them is not a plain command. */
function commandsOf(
  checks: readonly GoalCheckInput[],
): ReadonlyMap<string, GoalCheckCommand> | undefined {
  const commands = new Map<string, GoalCheckCommand>();
  for (const check of checks) {
    if (check.kind !== 'command') continue;
    const text = check.text.trim();
    const command = parseGoalCheckCommand(text);
    if (command === undefined) return undefined;
    commands.set(text, command);
  }
  return commands;
}

/**
 * Runs one goal at a time: a turn, then the user's checks, then the budget,
 * until the checks pass or something ends it.
 *
 * The checks live here and nowhere the model can reach. An interrupt (the
 * user's stop, a spent budget, a changed account) wins over whatever is being
 * waited for, so the loop never has to finish a turn before it can end.
 */
export class GoalModeRunner {
  private readonly service = new GoalModeService();
  private active: ActiveGoal | undefined;

  constructor(private readonly ports: GoalModeRunnerPorts) {}

  /** What a panel opened in the middle of a goal should show. */
  get view(): GoalModeView | undefined {
    return this.active === undefined ? undefined : this.viewOf(this.active, this.active.phase);
  }

  start(request: GoalRunRequest): GoalRunStart {
    if (this.active !== undefined) return { started: false, problem: 'busy' };
    const commands = commandsOf(request.checks);
    if (commands === undefined) return { started: false, problem: 'command' };
    const runId = `goal:${randomUUID()}`;
    const declared = this.service.start(
      runId,
      request.statement,
      request.checks.map((check) => check.text),
      request.limits,
    );
    if (!declared.started) return { started: false, problem: declared.problem };
    const goal: ActiveGoal = {
      runId,
      statement: request.statement.trim(),
      checks: declared.checks.map(({ id, text }): HeldCheck => {
        const command = commands.get(text);
        return command === undefined
          ? { id, text, kind: 'person' }
          : { id, text, kind: 'command', command };
      }),
      origin: request.origin,
      startedAtMs: Date.now(),
      controller: new AbortController(),
      phase: 'running',
    };
    this.active = goal;
    return { started: true, finished: this.run(goal) };
  }

  /** Ends the goal at once, and with it the turn, check or question in progress. */
  interrupt(reason: GoalInterrupt): void {
    if (this.active !== undefined) this.interruptGoal(this.active, reason);
  }

  /** The user's answer to the checks only they can judge. False when nothing was asked. */
  answer(passed: boolean, note: string): boolean {
    const answer = this.active?.answer;
    if (answer === undefined) return false;
    answer({ passed, note });
    return true;
  }

  private interruptGoal(goal: ActiveGoal, reason: GoalInterrupt): void {
    if (goal.interrupt !== undefined) return;
    goal.interrupt = reason;
    if (reason === 'stopped') this.service.requestStop(goal.runId);
    goal.controller.abort();
  }

  private async run(goal: ActiveGoal): Promise<GoalEndReason> {
    const limits = this.service.status(goal.runId)?.limits;
    const deadline = setTimeout(() => {
      this.interruptGoal(goal, 'time');
    }, limits?.maxWallClockMs ?? 0);
    const poll = setInterval(() => {
      void this.sample(goal);
    }, GOAL_SPEND_POLL_MS);
    let reason: GoalEndReason;
    try {
      reason = await this.loop(goal);
    } catch (error: unknown) {
      if (goal.interrupt === undefined) this.ports.failed(error);
      reason = goal.interrupt ?? 'run-ended';
    } finally {
      clearTimeout(deadline);
      clearInterval(poll);
    }
    this.service.recordUsage(goal.runId, 0, this.elapsed(goal));
    this.active = undefined;
    this.ports.publish(this.viewOf(goal, reason));
    this.service.clear(goal.runId);
    return reason;
  }

  private async loop(goal: ActiveGoal): Promise<GoalEndReason> {
    const { signal } = goal.controller;
    this.publish(goal, 'running');
    // No first reading means no way to hold the goal to its spend limit.
    if (!(await untilAborted(this.measureSpend(goal), signal))) return 'spend-unreadable';
    await untilAborted(Promise.resolve(this.ports.announceFreeSpend?.()), signal);
    const conversation = await untilAborted(
      this.ports.openConversation(goal.statement, goal.origin),
      signal,
    );
    let failures: readonly GoalCheckFailure[] = [];
    let failedTurns = 0;
    for (;;) {
      const outcome = await this.turn(goal, conversation, failures);
      if (outcome === 'ended') return 'run-ended';
      failedTurns = outcome === 'failed' ? failedTurns + 1 : 0;
      const checked = await this.check(goal);
      if (checked === undefined) return 'check-refused';
      const end = await this.settleTurn(goal);
      if (end !== undefined) return end;
      if (failedTurns >= GOAL_MAX_FAILED_TURNS) return 'run-ended';
      failures = checked;
    }
  }

  private turn(
    goal: ActiveGoal,
    conversation: GoalConversation,
    failures: readonly GoalCheckFailure[],
  ): ReturnType<GoalModeRunnerPorts['runTurn']> {
    const { signal } = goal.controller;
    signal.throwIfAborted();
    this.publish(goal, 'running');
    const prompt = goalTurnPrompt(goal.statement, goal.checks, failures);
    return untilAborted(this.ports.runTurn(prompt, conversation, signal), signal);
  }

  /** The checks that did not pass, or `undefined` when one was refused. */
  private async check(goal: ActiveGoal): Promise<readonly GoalCheckFailure[] | undefined> {
    const { signal } = goal.controller;
    this.publish(goal, 'checking');
    const failures: GoalCheckFailure[] = [];
    for (const { command, id, text } of goal.checks) {
      if (command === undefined) continue;
      const result = await untilAborted(this.ports.runCheck(command, signal), signal);
      if (result.kind === 'refused') return undefined;
      this.service.recordCheck(goal.runId, id, result.kind === 'passed', 'The command exited 0.');
      if (result.kind === 'failed') failures.push({ text, detail: result.detail });
    }
    return this.checkWithPerson(goal, failures);
  }

  /** Asks the user only once every command passes; before that the answer is already no. */
  private async checkWithPerson(
    goal: ActiveGoal,
    failures: readonly GoalCheckFailure[],
  ): Promise<readonly GoalCheckFailure[]> {
    const asked = goal.checks.filter((check) => check.command === undefined);
    if (asked.length === 0) return failures;
    const answer: PersonAnswer =
      failures.length > 0 ? { passed: false, note: '' } : await this.askPerson(goal);
    for (const { id } of asked) {
      this.service.recordCheck(goal.runId, id, answer.passed, 'The user confirmed it.');
    }
    if (failures.length > 0 || answer.passed) return failures;
    const detail = answer.note === '' ? 'The user says this is not done yet.' : answer.note;
    return asked.map(({ text }) => ({ text, detail }));
  }

  private async askPerson(goal: ActiveGoal): Promise<PersonAnswer> {
    const answered = new Promise<PersonAnswer>((resolve) => {
      goal.answer = resolve;
    });
    this.publish(goal, 'waiting');
    try {
      return await untilAborted(answered, goal.controller.signal);
    } finally {
      delete goal.answer;
    }
  }

  private async settleTurn(goal: ActiveGoal): Promise<GoalEndReason | undefined> {
    const readable = await untilAborted(this.measureSpend(goal), goal.controller.signal);
    const decision = this.service.recordTurn(goal.runId, 0, this.elapsed(goal));
    if (decision === undefined) return 'run-ended';
    const end = endOf(decision);
    // Finished work is reported as finished even when its last price is unknown.
    return end === undefined && !readable ? 'spend-unreadable' : end;
  }

  /** Halfway through a turn: shows the figures, and ends the goal when a limit is reached. */
  private async sample(goal: ActiveGoal): Promise<void> {
    if (goal.meter !== undefined) {
      const readable = await this.measureSpend(goal);
      goal.unreadReads = readable ? 0 : (goal.unreadReads ?? 0) + 1;
      // A long turn must not run on with its spend unknown: end the goal, as the command line does.
      if (goal.unreadReads >= GOAL_MAX_FAILED_SPEND_READS) {
        this.interruptGoal(goal, 'spend-unreadable');
        return;
      }
    }
    if (this.active !== goal || goal.interrupt !== undefined) return;
    this.service.recordUsage(goal.runId, 0, this.elapsed(goal));
    this.ports.publish(this.viewOf(goal, goal.phase));
    const status = this.service.status(goal.runId);
    if (
      status !== undefined &&
      openChecks(status.goal).length > 0 &&
      status.usage.spendMicroUsd >= status.limits.maxSpendMicroUsd
    ) {
      this.interruptGoal(goal, 'spend');
    }
  }

  /**
   * Adds what was used since the last look. False when the account cannot say.
   *
   * Counted and recorded in one step, so a look during a turn and the one at
   * its end cannot both add the same amount.
   */
  private async measureSpend(goal: ActiveGoal): Promise<boolean> {
    try {
      const reading = await this.ports.readSpend();
      const meter =
        goal.meter === undefined
          ? startGoalSpendMeter(reading)
          : advanceGoalSpendMeter(goal.meter, reading);
      if (meter === undefined) return false;
      goal.meter = meter;
      const counted = this.service.status(goal.runId)?.usage.spendMicroUsd ?? 0;
      const added = goalSpentMicroUsd(meter) - counted;
      this.service.recordUsage(goal.runId, added, this.elapsed(goal));
      return true;
    } catch (error: unknown) {
      this.ports.failed(error);
      return false;
    }
  }

  private elapsed(goal: ActiveGoal): number {
    return Math.max(0, Date.now() - goal.startedAtMs);
  }

  private publish(goal: ActiveGoal, phase: GoalPhase): void {
    goal.phase = phase;
    this.ports.publish(this.viewOf(goal, phase));
  }

  private viewOf(goal: ActiveGoal, state: GoalModeView['state']): GoalModeView {
    const status = this.service.status(goal.runId);
    if (status === undefined) throw new Error('Goal mode has no such goal');
    const unpriced = goal.meter === undefined ? undefined : goalSpendUnpricedTokens(goal.meter);
    return {
      runId: goal.runId,
      state,
      status,
      ...(unpriced === undefined ? {} : { unpricedTokens: unpriced }),
    };
  }
}
