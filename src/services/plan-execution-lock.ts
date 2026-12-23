import type { AgentMode } from '../core/agent-mode.types';
import type { PermissionMode } from '../core/permission-policy.types';
import type { PlanExecutionLockPort } from './plan-comment-service.types';

interface ModeReader {
  read(): { readonly agentMode: AgentMode; readonly permissionMode: PermissionMode };
}

interface ModeSelector {
  selectAgentMode(mode: AgentMode): Promise<void>;
  selectPermissionMode(mode: PermissionMode): Promise<boolean>;
}

/**
 * Keeps the agent read-only while a plan waits for approval.
 *
 * Both modes move together. The Agent selector's Plan only shapes the prompt of
 * a Runtime V2 run; the Plan permission mode is what the policy enforces on
 * every tool call, and it denies without asking.
 */
export class PlanExecutionLock implements PlanExecutionLockPort {
  /** Asking for every change, when the user was already in Plan before the review. */
  private before: PermissionMode = 'ASK';

  constructor(
    private readonly configuration: ModeReader,
    private readonly modes: ModeSelector,
    /**
     * Also set the Agent selector to Plan. That one is written to the workspace's
     * `.vscode/settings.json`, so a short, private lock leaves it alone.
     */
    private readonly alsoAgentSelector = true,
  ) {}

  async lock(): Promise<boolean> {
    const current = this.configuration.read().permissionMode;
    if (current !== 'PLAN') {
      this.before = current;
      await this.modes.selectPermissionMode('PLAN');
    }
    if (this.alsoAgentSelector && this.configuration.read().agentMode !== 'PLAN') {
      await this.modes.selectAgentMode('PLAN');
    }
    return this.configuration.read().permissionMode === 'PLAN';
  }

  /**
   * Gives back the mode the user had, through the same service as the mode
   * selector: an organization's ceiling still applies and an autonomous mode is
   * still confirmed. A mode the user picked during the review is kept.
   */
  async release(): Promise<boolean> {
    if (this.configuration.read().permissionMode === 'PLAN') {
      await this.modes.selectPermissionMode(this.before);
    }
    if (this.configuration.read().permissionMode === 'PLAN') return false;
    if (!this.alsoAgentSelector) return true;
    await this.modes.selectAgentMode('AUTO');
    return this.configuration.read().agentMode !== 'PLAN';
  }
}
