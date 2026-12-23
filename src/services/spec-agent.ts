import { enforcedPermissionMode } from '../core/agent-mode';

import { runGoalCheck } from './goal-mode-check';
import { openGoalConversation, runGoalTurn } from './goal-mode-host';
import { GOAL_MODE_SIDEBAR_SESSION } from './goal-mode.constants';
import { PlanConversation } from './plan-conversation';
import { PlanExecutionLock } from './plan-execution-lock';

import type { GoalCheckCommand } from '../core/goal-check.types';
import type { FeatureHost } from './feature-host.types';
import type { GoalCheckResult, GoalConversation, GoalTurnOutcome } from './goal-mode-runner.types';
import type { SpecAgentPort, SpecDraftAnswer, SpecKey } from './spec-service.types';

/**
 * The agent runs of a spec, all of them ordinary runs in one conversation.
 *
 * Writing a file of the spec happens in Plan mode, which the tool policy
 * enforces on every call, so no code can be written before the tasks are
 * approved. The mode the user had comes back after the run.
 */
export class SpecAgent implements SpecAgentPort {
  private readonly conversations = new Map<string, GoalConversation>();
  private readonly answers: PlanConversation;
  private readonly lock: PlanExecutionLock;

  constructor(
    private readonly host: FeatureHost,
    /** Told when the mode the user had could not be given back. */
    private readonly leftReadOnly: () => void,
  ) {
    this.answers = new PlanConversation(host);
    this.lock = new PlanExecutionLock(host.configuration, host.coordinator.sessionControls, false);
  }

  canChangeFiles(): boolean {
    const { agentMode, permissionMode } = this.host.configuration.read();
    return enforcedPermissionMode(permissionMode, agentMode) !== 'PLAN';
  }

  async draft(key: SpecKey, prompt: string, signal: AbortSignal): Promise<SpecDraftAnswer> {
    // A user who already works in Plan mode stays in it afterwards.
    if (!this.canChangeFiles()) return this.ask(key, prompt, signal);
    // The lock is for the whole window: a run that is editing now would have every further edit refused.
    if (this.host.state.snapshot.generationQueue.active.some((run) => run.kind === 'agent')) {
      return { kind: 'busy' };
    }
    try {
      await this.lock.lock();
      if (this.canChangeFiles()) return { kind: 'not-read-only' };
      return await this.ask(key, prompt, signal);
    } finally {
      if (!(await this.lock.release())) this.leftReadOnly();
    }
  }

  async work(key: SpecKey, prompt: string, signal: AbortSignal): Promise<GoalTurnOutcome> {
    const conversation = await this.conversation(key);
    signal.throwIfAborted();
    return runGoalTurn(this.host, prompt, conversation, signal);
  }

  check(command: GoalCheckCommand, signal: AbortSignal): Promise<GoalCheckResult> {
    return runGoalCheck(this.host, command, signal);
  }

  private async ask(key: SpecKey, prompt: string, signal: AbortSignal): Promise<SpecDraftAnswer> {
    const conversation = await this.conversation(key);
    const before = await this.answers.newestAnswer(conversation.threadId);
    signal.throwIfAborted();
    const outcome = await runGoalTurn(this.host, prompt, conversation, signal);
    signal.throwIfAborted();
    if (outcome !== 'completed') return { kind: outcome === 'failed' ? 'failed' : 'no-answer' };
    const answer = await this.answers.newestAnswer(conversation.threadId);
    return answer === undefined || answer.messageId === before?.messageId
      ? { kind: 'no-answer' }
      : { kind: 'answered', text: answer.text };
  }

  /** One conversation per spec while its tab is open, so the user can follow every step in it. */
  private async conversation(key: SpecKey): Promise<GoalConversation> {
    const id = `${key.folderKey}\n${key.name}`;
    const known = this.conversations.get(id);
    if (known !== undefined && this.host.chatView.holdsThread(known.threadId)) return known;
    const opened = await openGoalConversation(this.host, `Spec: ${key.name}`, {
      sessionId: GOAL_MODE_SIDEBAR_SESSION,
    });
    this.conversations.set(id, opened);
    return opened;
  }
}
