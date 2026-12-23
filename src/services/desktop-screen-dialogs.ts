import * as vscode from 'vscode';

import { DESKTOP_LIMITS } from '../core/desktop-screen.constants';

import type { DesktopRiskReason } from '../core/desktop-screen.types';
import type {
  DesktopActionRequest,
  DesktopApprovalPort,
  DesktopConsentRequest,
} from './desktop-screen.types';

/** Resolves false when the dialog is closed, when Escape is pressed, and when `signal` aborts. */
async function ask(
  message: string,
  detail: string,
  button: string,
  signal: AbortSignal,
): Promise<boolean> {
  if (signal.aborted) return false;
  let withdraw: () => void = () => undefined;
  const withdrawn = new Promise<undefined>((resolve) => {
    withdraw = () => {
      resolve(undefined);
    };
  });
  signal.addEventListener('abort', withdraw, { once: true });
  try {
    const answer = vscode.window.showWarningMessage(message, { modal: true, detail }, button);
    return (await Promise.race([answer, withdrawn])) === button;
  } finally {
    signal.removeEventListener('abort', withdraw);
  }
}

/** The stop key the manifest binds: Cmd on macOS, Ctrl elsewhere. */
function stopKey(platform: NodeJS.Platform): string {
  return platform === 'darwin' ? 'Cmd+Alt+Shift+Escape' : 'Ctrl+Alt+Shift+Escape';
}

function consentDetail(request: DesktopConsentRequest, platform: NodeJS.Platform): string {
  const { vision } = request;
  return [
    vscode.l10n.t(
      'ClawAI will start a separate container with its own virtual screen. It cannot see or touch your own desktop.',
    ),
    vscode.l10n.t('Image: {0} ({1})', request.image, request.imageId),
    vscode.l10n.t('Network: off. No folders are shared.'),
    vision === undefined
      ? vscode.l10n.t('Screenshots: not sent. The selected model gets text only.')
      : vscode.l10n.t('Screenshots go to: {0} ({1})', vision.provider, vision.model),
    vscode.l10n.t(
      'Text inside screenshots may not be fully hidden. Do not show secrets in this app.',
    ),
    ...(request.allowTerminals
      ? [vscode.l10n.t('Terminal windows are allowed in this session.')]
      : []),
    vscode.l10n.t(
      'Limits: {0} minutes, {1} screenshots, {2} actions. Every action asks first.',
      String(DESKTOP_LIMITS.activeMs / 60_000),
      String(DESKTOP_LIMITS.screenshots),
      String(DESKTOP_LIMITS.inputActions),
    ),
    vscode.l10n.t('Stop at any time with {0} or the status bar.', stopKey(platform)),
  ].join('\n');
}

function riskText(risk: DesktopRiskReason): string {
  switch (risk) {
    case 'consequential-target':
      return vscode.l10n.t('It may send, delete, install, buy or confirm something.');
    case 'first-typing':
      return vscode.l10n.t('This is the first typing in this window.');
    case 'stale-picture':
      return vscode.l10n.t('The last picture of the screen is old or missing.');
    case 'unexpected-window':
      return vscode.l10n.t('This window was not opened by the agent.');
    case 'suspicious-screen':
      return vscode.l10n.t('The screen shows text that looks like instructions to the agent.');
  }
}

/** Everything the call will do, quoted, so no value can pose as another line of the dialog. */
function actionDetail({ operation, targets, risks, usage }: DesktopActionRequest): string {
  const { operation: name, ...values } = operation;
  return [
    ...risks.map((risk) => `! ${riskText(risk)}`),
    vscode.l10n.t('Action: {0}', `${name} ${JSON.stringify(values)}`),
    ...targets.flatMap((target) => [
      vscode.l10n.t('Window: {0}', JSON.stringify(`${target.app}: ${target.title}`)),
      vscode.l10n.t('Element: {0}', JSON.stringify(`${target.role}: ${target.name}`)),
    ]),
    vscode.l10n.t(
      'Used so far: {0} screenshots, {1} actions',
      String(usage.screenshots),
      String(usage.inputActions),
    ),
  ].join('\n');
}

/**
 * The desktop's questions, as native modal dialogs: drawn by the editor, so nothing in
 * the container or the chat panel can imitate or cover one, and closing one is "no".
 * There is no "always allow".
 */
export function desktopApprovals(
  platform: NodeJS.Platform = process.platform,
): DesktopApprovalPort {
  return {
    consent: (request, signal) =>
      ask(
        vscode.l10n.t('Start desktop control?'),
        consentDetail(request, platform),
        vscode.l10n.t('Start desktop control'),
        signal,
      ),
    provider: ({ provider, model }, signal) =>
      ask(
        vscode.l10n.t('Send desktop screenshots to {0} ({1})?', provider, model),
        vscode.l10n.t(
          'Text inside screenshots may not be fully hidden. Do not show secrets in this app.',
        ),
        vscode.l10n.t('Send screenshots'),
        signal,
      ),
    action: (request, signal) =>
      ask(
        request.risks.length === 0
          ? vscode.l10n.t('Allow this desktop action?')
          : vscode.l10n.t('Allow this high-risk desktop action?'),
        actionDetail(request),
        vscode.l10n.t('Allow this once'),
        signal,
      ),
    resume: (signal) =>
      ask(
        vscode.l10n.t('A security prompt appeared in the desktop container. Keep it running?'),
        vscode.l10n.t('The agent was refused and did not answer the prompt.'),
        vscode.l10n.t('Keep it running'),
        signal,
      ),
  };
}
