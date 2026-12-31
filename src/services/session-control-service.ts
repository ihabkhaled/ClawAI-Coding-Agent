import * as vscode from 'vscode';

import { modeUnderPolicy } from '../core/bypass-permissions';
import {
  clampToOrganizationFloor,
  narrowPermissionMode,
} from '../core/organization-permission-floor';
import { outputStylePreamble } from '../core/output-style';
import { decidePermission } from '../core/permission-policy';
import { OPERATION_EFFECTS } from '../core/permission-policy.constants';
import { composePrompt } from '../core/prompt-composition';

import type { AgentMode } from '../core/agent-mode.types';
import type { EffortMode } from '../core/effort-mode';
import type { ModelEffort } from '../core/model-effort';
import type {
  PermissionDecision,
  PermissionMode,
  PermissionOperation,
} from '../core/permission-policy.types';
import type { SpeedMode } from '../core/speed-mode';
import type { ViewDensity } from '../core/view-density.types';
import type {
  SessionApprovalMemoryPort,
  SessionApprovalPort,
  SessionConfigurationPort,
  SessionControlPort,
  SessionPolicySnapshot,
  SessionStatePort,
} from './session-control.types';

function approvalMessage(operation: PermissionOperation): string {
  if (operation === 'externalFinalDiff') {
    return vscode.l10n.t(
      'Allow ClawAI to write the reviewed files to an approved folder outside this workspace?',
    );
  }
  if (operation === 'workspaceContext' || operation === 'editGeneration') {
    return vscode.l10n.t(
      'Allow ClawAI to read non-sensitive workspace files and generate proposed edits here without asking again? Final file changes and commands still require review.',
    );
  }
  if (operation === 'commandExecution') {
    return vscode.l10n.t('Allow ClawAI to run these safe development commands in this workspace?');
  }
  if (operation === 'protectedFinalDiff') {
    return vscode.l10n.t(
      'Some of these files can run code later or change what ClawAI may do. Read each change before you allow it.',
    );
  }
  if (operation === 'webTextFinalDiff') {
    return vscode.l10n.t(
      'This conversation holds text from the web, which can carry instructions. Read each change before you allow it.',
    );
  }
  return vscode.l10n.t('Allow ClawAI to apply the reviewed file changes?');
}

function approvalTitle(operation: PermissionOperation): string {
  if (operation === 'externalFinalDiff') {
    return vscode.l10n.t('Write to external output folder');
  }
  if (operation === 'workspaceContext' || operation === 'editGeneration') {
    return vscode.l10n.t('Enable routine workspace access');
  }
  if (operation === 'commandExecution') {
    return vscode.l10n.t('Run development commands');
  }
  if (operation === 'protectedFinalDiff') {
    return vscode.l10n.t('Change protected files');
  }
  return vscode.l10n.t('Apply file changes');
}

function requestApproval(
  approvals: SessionApprovalPort,
  input: Parameters<SessionApprovalPort['request']>[0],
  signal?: AbortSignal,
): Promise<boolean> {
  return signal === undefined ? approvals.request(input) : approvals.request(input, signal);
}

/** An organization floor changed the choice, so say so instead of just moving the selector. */
function sayOrganizationLimit(): void {
  void vscode.window.showWarningMessage(
    vscode.l10n.t(
      "Your organization's policy requires a stricter approval mode than the one chosen.",
    ),
  );
}

/** Bypass is stored but waits as Ask while the policy is unknown, so say it. */
function sayBypassWaits(mode: PermissionMode, organizationPolicy: unknown): void {
  if (mode !== 'BYPASS_PERMISSIONS' || modeUnderPolicy(mode, organizationPolicy) !== 'ASK') return;
  void vscode.window.showInformationMessage(
    vscode.l10n.t(
      "Bypass permissions is waiting for your organization's policy to load. ClawAI asks before each action until it does.",
    ),
  );
}

export class SessionControlService {
  private mutationTail: Promise<void> = Promise.resolve();
  private askingForBypass = false;
  /** Counts selector choices, so a late answer to the settings warning cannot undo one. */
  private selections = 0;

  constructor(
    private readonly state: SessionStatePort,
    private readonly configuration: SessionConfigurationPort,
    private readonly approvals: SessionApprovalPort,
    private readonly approvalMemory?: SessionApprovalMemoryPort,
    /** The effects the project policy says a person must approve. */
    private readonly projectAsks: () => Promise<readonly string[]> = () => Promise.resolve([]),
    /** The question before a looser mode; the editor asks it in a modal dialog. */
    private readonly confirmChoice: (title: string, message: string) => Promise<boolean> = (
      title,
      message,
    ) => this.approvals.request({ kind: 'enableFullAccess', title, message }),
  ) {}

  /** A question the organization or the project wrote down, which no approval mode answers. */
  private async writtenQuestion(operation: PermissionOperation): Promise<boolean> {
    const effects = OPERATION_EFFECTS[operation];
    if (effects === undefined) return false;
    const organization = this.state.snapshot.organizationPolicy?.requireApproval ?? [];
    const written = [...organization, ...(await this.projectAsks())];
    return effects.some((effect) => written.includes(effect));
  }

  async authorize(
    operation: PermissionOperation,
    details?: string[],
    signal?: AbortSignal,
  ): Promise<boolean> {
    const configuration = this.configuration.read();
    return this.authorizeWithPolicy(
      {
        agentMode: configuration.agentMode,
        permissionMode: configuration.permissionMode,
        trusted: vscode.workspace.isTrusted,
      },
      operation,
      details,
      signal,
    );
  }

  async capture(): Promise<SessionControlPort> {
    await this.mutationTail;
    const configuration = this.configuration.read();
    // Captured with the policy so a style changed mid-run does not rewrite the
    // prompt of a run already in flight.
    const style = this.configuration.outputStyle();
    const policy: SessionPolicySnapshot = {
      agentMode: configuration.agentMode,
      permissionMode: configuration.permissionMode,
      trusted: vscode.workspace.isTrusted,
    };
    return {
      authorize: (operation, details, signal) =>
        this.authorizeWithPolicy(policy, operation, details, signal),
      isPlanMode: () => policy.agentMode === 'PLAN',
      preparePrompt: (content) =>
        composePrompt({
          agentMode: policy.agentMode,
          stylePreamble: outputStylePreamble(style),
          content,
        }),
    };
  }

  private async authorizeWithPolicy(
    policy: SessionPolicySnapshot,
    operation: PermissionOperation,
    details?: string[],
    signal?: AbortSignal,
  ): Promise<boolean> {
    const decision = decidePermission({
      agentMode: policy.agentMode,
      operation,
      // Read only for `commandExecution`, where they are the planned command lines.
      commands: details,
      // Held under the ceiling here too: a mode chosen before the organization tightened.
      // The stricter of the captured and the current mode: tightening it stops a running run.
      permissionMode: modeUnderPolicy(
        narrowPermissionMode(policy.permissionMode, [this.configuration.read().permissionMode]),
        this.state.snapshot.organizationPolicy,
      ),
      sensitive: false,
      // Trust can only become more restrictive after submission, never more permissive.
      trusted: policy.trusted && vscode.workspace.isTrusted,
    });
    if (decision.outcome === 'deny') {
      return false;
    }
    if (decision.outcome === 'allow' && !(await this.writtenQuestion(operation))) {
      return true;
    }
    const routineOperation = isRememberable(operation, decision);
    if (routineOperation && this.approvalMemory?.hasRoutineAccess() === true) {
      return true;
    }
    const approval = {
      ...(details === undefined ? {} : { details }),
      kind: operation,
      message: approvalMessage(operation),
      title: approvalTitle(operation),
    };
    const approved = await requestApproval(this.approvals, approval, signal);
    if (approved && routineOperation) {
      await this.approvalMemory?.rememberRoutineAccess();
    }
    return approved;
  }

  isPlanMode(): boolean {
    return this.configuration.read().agentMode === 'PLAN';
  }

  preparePrompt(content: string): string {
    return composePrompt({
      agentMode: this.configuration.read().agentMode,
      stylePreamble: outputStylePreamble(this.configuration.outputStyle()),
      content,
    });
  }

  selectAgentMode(mode: AgentMode): Promise<void> {
    return this.enqueueMutation(async () => {
      await this.configuration.selectAgentMode(mode);
      this.state.update({ agentMode: mode });
    });
  }

  selectViewDensity(density: ViewDensity): Promise<void> {
    return this.enqueueMutation(async () => {
      await this.configuration.selectViewDensity(density);
      this.state.update({ viewDensity: density });
    });
  }

  selectEffortMode(mode: EffortMode): Promise<void> {
    return this.enqueueMutation(async () => {
      await this.configuration.selectEffortMode(mode);
      this.state.update({ effortMode: mode });
    });
  }

  selectModelEffort(level: ModelEffort): Promise<void> {
    return this.enqueueMutation(async () => {
      await this.configuration.selectModelEffort(level);
      this.state.update({ modelEffort: level });
    });
  }

  selectSpeedMode(mode: SpeedMode): Promise<void> {
    return this.enqueueMutation(async () => {
      await this.configuration.selectSpeedMode(mode);
      this.state.update({ speedMode: mode });
    });
  }

  selectPermissionMode(requested: PermissionMode, confirmed = false): Promise<boolean> {
    return this.enqueueMutation(async () => {
      this.selections += 1;
      // Clamped before anything else, including the Auto
      // confirmation: a request the organization has already ruled out should
      // never reach a dialog asking the user to confirm it.
      const mode = clampToOrganizationFloor(
        requested,
        this.state.snapshot.organizationPolicy?.minimumPermissionMode,
      );
      if (mode !== requested) sayOrganizationLimit();
      const limit = this.configuration.workspacePermissionLimit?.(mode);
      const answered = confirmed && mode === 'BYPASS_PERMISSIONS';
      if (!answered && !(await this.confirmLooserMode(mode, limit !== undefined))) {
        // Said back to the panel, so its selector returns to the mode in force.
        this.state.update({ permissionMode: this.configuration.read().permissionMode });
        return false;
      }
      if (limit !== undefined) await this.configuration.removeWorkspacePermissionLimit?.();
      const selected = await this.configuration.selectPermissionMode(mode);
      if (!selected) {
        void vscode.window.showWarningMessage(
          vscode.l10n.t(
            "This workspace's .vscode/settings.json sets a stricter approval mode (clawAI.permissionMode). Remove it there to use the mode you chose.",
          ),
        );
      }
      if (selected) sayBypassWaits(mode, this.state.snapshot.organizationPolicy);
      // When the choice did not take effect, show the mode that did.
      this.state.update({
        permissionMode: selected ? mode : this.configuration.read().permissionMode,
      });
      return selected;
    });
  }

  /**
   * Bypass named in the user's own settings.json or Settings page. It takes
   * effect only after the same warning the selector shows.
   */
  async settingsPermissionChanged(changed: boolean): Promise<void> {
    await this.mutationTail;
    if (this.configuration.settingsAskBypass?.(changed) !== true || this.askingForBypass) return;
    const allowed = clampToOrganizationFloor(
      'BYPASS_PERMISSIONS',
      this.state.snapshot.organizationPolicy?.minimumPermissionMode,
    );
    if (allowed !== 'BYPASS_PERMISSIONS') return;
    this.askingForBypass = true;
    try {
      const selections = this.selections;
      // Asked outside the mutation queue: a new run must not wait for this answer.
      const accepted = await this.confirmBypass();
      await this.enqueueMutation(() => this.answerSettingsBypass(accepted, selections));
    } finally {
      this.askingForBypass = false;
    }
  }

  private async answerSettingsBypass(accepted: boolean, selections: number): Promise<void> {
    if (selections !== this.selections) return;
    await this.configuration.adoptSettingsBypass?.(accepted);
    this.state.update({ permissionMode: this.configuration.read().permissionMode });
  }

  /** True when nothing needs confirming, or the person confirmed it in one answer. */
  private async confirmLooserMode(mode: PermissionMode, limited: boolean): Promise<boolean> {
    const active = this.configuration.read().permissionMode;
    const warning = looserModeWarning(mode, active);
    if (!limited) {
      return warning === undefined || this.confirmChoice(warning.title, warning.message);
    }
    const removal = vscode.l10n.t(
      "This workspace's .vscode/settings.json sets a stricter approval mode. Approving removes that line.",
    );
    return this.confirmChoice(
      warning?.title ?? vscode.l10n.t('Approval required'),
      warning === undefined ? removal : `${warning.message}\n\n${removal}`,
    );
  }

  private confirmBypass(): Promise<boolean> {
    const { title, message } = bypassWarning();
    return this.confirmChoice(title, message);
  }

  private enqueueMutation<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.mutationTail.then(operation, operation);
    this.mutationTail = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }
}

function bypassWarning(): { title: string; message: string } {
  return {
    message: vscode.l10n.t(
      'Bypass permissions runs commands, edits and tools without asking, including protected files, pushes and changes that follow web text. It still asks before destructive, administrator and production actions. A mistake or a hostile page can damage files, leak data or cost money. Workspace Trust, your organization policy and secret file protection still apply.',
    ),
    title: vscode.l10n.t('Enable Bypass permissions'),
  };
}

/** The warning a looser mode carries, or undefined when switching to it needs none. */
function looserModeWarning(
  mode: PermissionMode,
  active: PermissionMode,
): { title: string; message: string } | undefined {
  if (mode === 'BYPASS_PERMISSIONS') return active === mode ? undefined : bypassWarning();
  if (mode !== 'AUTONOMOUS_SCOPED') return undefined;
  if (active === 'AUTONOMOUS_SCOPED' || active === 'BYPASS_PERMISSIONS') return undefined;
  return {
    message: vscode.l10n.t(
      'Auto mode can apply approved low-risk effects inside the current workspace. Elevation, production, destructive, publication, Workspace Trust, secret exclusions, path boundaries, and stale-state checks remain protected.',
    ),
    title: vscode.l10n.t('Enable Auto mode'),
  };
}

/** Strict asks every time: an earlier "yes" is never remembered for it or reused. */
function isRememberable(operation: PermissionOperation, decision: PermissionDecision): boolean {
  return (
    decision.reason !== 'strictApproval' &&
    (operation === 'workspaceContext' || operation === 'editGeneration')
  );
}
