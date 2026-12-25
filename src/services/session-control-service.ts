import * as vscode from 'vscode';

import { clampToOrganizationFloor } from '../core/organization-permission-floor';
import { outputStylePreamble } from '../core/output-style';
import { decidePermission } from '../core/permission-policy';
import { composePrompt } from '../core/prompt-composition';

import type { AgentMode } from '../core/agent-mode.types';
import type { EffortMode } from '../core/effort-mode';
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

export class SessionControlService {
  private mutationTail: Promise<void> = Promise.resolve();

  constructor(
    private readonly state: SessionStatePort,
    private readonly configuration: SessionConfigurationPort,
    private readonly approvals: SessionApprovalPort,
    private readonly approvalMemory?: SessionApprovalMemoryPort,
  ) {}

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
      permissionMode: policy.permissionMode,
      sensitive: false,
      // Trust can only become more restrictive after submission, never more permissive.
      trusted: policy.trusted && vscode.workspace.isTrusted,
    });
    if (decision.outcome === 'allow') {
      return true;
    }
    if (decision.outcome === 'deny') {
      return false;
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

  selectSpeedMode(mode: SpeedMode): Promise<void> {
    return this.enqueueMutation(async () => {
      await this.configuration.selectSpeedMode(mode);
      this.state.update({ speedMode: mode });
    });
  }

  selectPermissionMode(requested: PermissionMode): Promise<boolean> {
    return this.enqueueMutation(async () => {
      // Clamped before anything else, including the Autonomous Scoped
      // confirmation: a request the organization has already ruled out should
      // never reach a dialog asking the user to confirm it.
      const mode = clampToOrganizationFloor(
        requested,
        this.state.snapshot.organizationPolicy?.minimumPermissionMode,
      );
      const autonomousRequested = mode === 'AUTONOMOUS_SCOPED' || mode === 'BYPASS_PERMISSIONS';
      const autonomousActive = ['AUTONOMOUS_SCOPED', 'BYPASS_PERMISSIONS'].includes(
        this.configuration.read().permissionMode,
      );
      if (
        autonomousRequested &&
        !autonomousActive &&
        !(await this.approvals.request({
          kind: 'enableFullAccess',
          message: vscode.l10n.t(
            'Autonomous Scoped mode can apply approved low-risk effects inside the current workspace. Elevation, production, destructive, publication, Workspace Trust, secret exclusions, path boundaries, and stale-state checks remain protected.',
          ),
          title: vscode.l10n.t('Enable Autonomous Scoped mode'),
        }))
      ) {
        return false;
      }
      const selected = await this.configuration.selectPermissionMode(mode);
      if (!selected) {
        void vscode.window.showWarningMessage(
          vscode.l10n.t(
            "This workspace's .vscode/settings.json sets a stricter approval mode (clawAI.permissionMode). Remove it there to use the mode you chose.",
          ),
        );
      }
      // When the choice did not take effect, show the mode that did.
      this.state.update({
        permissionMode: selected ? mode : this.configuration.read().permissionMode,
      });
      return selected;
    });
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

/** Strict asks every time: an earlier "yes" is never remembered for it or reused. */
function isRememberable(operation: PermissionOperation, decision: PermissionDecision): boolean {
  return (
    decision.reason !== 'strictApproval' &&
    (operation === 'workspaceContext' || operation === 'editGeneration')
  );
}
