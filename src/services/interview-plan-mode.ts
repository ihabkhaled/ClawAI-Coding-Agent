import * as vscode from 'vscode';

import { INTERVIEW_COMMAND } from '../core/interview-command.constants';
import { parseSlashInvocation } from '../core/slash-command';

import type { ConfigurationService } from './configuration-service';
import type { InterviewPlanModePorts } from './interview-plan-mode.types';

/**
 * Puts the agent in Plan mode before an `/interview` request is queued.
 *
 * The command's text asks for no edits, but a prompt is not a guard: Plan mode
 * is, because the tool policy enforces it on every call. The user leaves it by
 * choosing Auto once the summary is right, and that choice is the agreement.
 * If Plan mode cannot be set, this throws and the request is not sent.
 */
export async function planModeForInterview(
  content: string,
  ports: InterviewPlanModePorts,
): Promise<void> {
  if (parseSlashInvocation(content.trim())?.name !== INTERVIEW_COMMAND) return;
  if (ports.agentMode() !== 'PLAN') await ports.selectAgentMode('PLAN');
  if (ports.agentMode() !== 'PLAN') {
    throw new Error(
      vscode.l10n.t('The interview did not start: Plan mode could not be turned on.'),
    );
  }
  await ports.notice(
    vscode.l10n.t(
      'Interview: the agent is in Plan mode and cannot edit files. When the summary is right, set Agent to Auto and reply "go ahead".',
    ),
  );
}

/** The coordinator's configuration and panel, as the two things this guard needs. */
export function interviewPorts(
  configuration: Pick<ConfigurationService, 'read' | 'selectAgentMode'>,
  view: { postNotice(message: string): Promise<void> | Thenable<unknown> } | null | undefined,
): InterviewPlanModePorts {
  return {
    agentMode: () => configuration.read().agentMode,
    selectAgentMode: (mode) => configuration.selectAgentMode(mode),
    notice: async (message) => {
      await view?.postNotice(message);
    },
  };
}
