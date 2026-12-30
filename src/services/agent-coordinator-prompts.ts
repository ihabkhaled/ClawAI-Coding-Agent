import * as vscode from 'vscode';

import { resolveModelSelection } from '../core/model-catalog';
import { speedRoutingMode } from '../core/speed-mode';

import type { ParallelResponse } from '../backend/contracts';
import type { ModelCatalogEntry } from '../core/model-catalog';
import type { RuntimeConfiguration } from './configuration-service';
import type { WorkflowKind } from './workflow-service';

export interface ComparePromptResult {
  content: string;
  modelKeys: string[];
  judgeModelKey?: string;
}

export function currentModelSelection(
  configuration: RuntimeConfiguration,
  models: ModelCatalogEntry[],
  requestModelKey?: string,
) {
  // Only nothing picked becomes automatic. A pick that is gone is refused below:
  // swapping it for another model could spend money the user did not choose to.
  const configuredRoutingMode =
    configuration.routingMode === 'MANUAL_MODEL' && configuration.selectedModel === ''
      ? 'AUTO'
      : configuration.routingMode;
  const configuredSelectedModel =
    configuredRoutingMode === 'AUTO' ? '' : configuration.selectedModel;
  const chosenRoutingMode =
    requestModelKey === undefined
      ? configuredRoutingMode
      : requestModelKey === 'AUTO'
        ? 'AUTO'
        : 'MANUAL_MODEL';
  const routingMode = speedRoutingMode(chosenRoutingMode, configuration.speedMode);
  const selectedModel =
    requestModelKey === undefined
      ? configuredSelectedModel
      : requestModelKey === 'AUTO'
        ? ''
        : requestModelKey;
  const selection = resolveModelSelection(routingMode, selectedModel, models);
  return {
    routingMode: selection.routingMode,
    ...(selection.provider === undefined ? {} : { provider: selection.provider }),
    ...(selection.model === undefined ? {} : { model: selection.model }),
  };
}

export function modelSelectionLabel(models: ModelCatalogEntry[], requestModelKey: string): string {
  if (requestModelKey === 'AUTO') {
    return vscode.l10n.t('Automatic routing');
  }
  return models.find((model) => model.key === requestModelKey)?.displayName ?? requestModelKey;
}

export async function promptQuestion(): Promise<string | null> {
  const content = await vscode.window.showInputBox({
    title: vscode.l10n.t('Ask ClawAI'),
    prompt: vscode.l10n.t('What would you like to know?'),
    ignoreFocusOut: true,
  });
  return content === undefined || content.trim().length === 0 ? null : content;
}

export async function pickModelKey(models: ModelCatalogEntry[]): Promise<string | null> {
  const choice = await vscode.window.showQuickPick(
    [
      {
        label: vscode.l10n.t('AUTO Router'),
        description: vscode.l10n.t('Let ClawAI choose the route'),
        modelKey: 'AUTO',
      },
      ...models.map((model) => ({
        label: model.displayName,
        description: model.key,
        modelKey: model.key,
      })),
    ],
    {
      title: vscode.l10n.t('Select ClawAI model'),
    },
  );
  return choice?.modelKey ?? null;
}

export async function pickCompareInput(
  models: ModelCatalogEntry[],
  judgeEnabled: boolean,
): Promise<ComparePromptResult | null> {
  const content = await vscode.window.showInputBox({
    title: judgeEnabled
      ? vscode.l10n.t('Compare and judge responses')
      : vscode.l10n.t('Compare models'),
    prompt: vscode.l10n.t('What should the models answer?'),
    ignoreFocusOut: true,
  });
  if (content === undefined || content.trim().length === 0) {
    return null;
  }
  const choices = await vscode.window.showQuickPick(
    models.map((model) => ({
      label: model.displayName,
      description: model.key,
      modelKey: model.key,
    })),
    {
      canPickMany: true,
      title: vscode.l10n.t('Choose 2–5 models'),
    },
  );
  if (choices === undefined || choices.length < 2 || choices.length > 5) {
    await vscode.window.showWarningMessage(vscode.l10n.t('Choose between 2 and 5 models.'));
    return null;
  }
  const modelKeys = choices.map((choice) => choice.modelKey);
  if (!judgeEnabled) return { content, modelKeys };
  const judge = await pickJudgeModel(models);
  if (judge === undefined) return null;
  return { content, modelKeys, ...(judge.length === 0 ? {} : { judgeModelKey: judge }) };
}

/** An empty string is "the first selected model"; undefined is a closed list. */
async function pickJudgeModel(models: ModelCatalogEntry[]): Promise<string | undefined> {
  const choice = await vscode.window.showQuickPick(
    [
      { label: vscode.l10n.t('First selected model'), description: '', modelKey: '' },
      ...models.map((model) => ({
        label: model.displayName,
        description: model.key,
        modelKey: model.key,
      })),
    ],
    { matchOnDescription: true, title: vscode.l10n.t('Judge model') },
  );
  return choice?.modelKey;
}

export async function promptWorkflowRequest(kind: WorkflowKind): Promise<string | null> {
  const value = await vscode.window.showInputBox({
    title: vscode.l10n.t('ClawAI {0}', kind),
    prompt: vscode.l10n.t('Describe the desired outcome and constraints.'),
    ignoreFocusOut: true,
  });
  return value === undefined || value.trim().length === 0 ? null : value;
}

export { contextualPrompt } from '../core/context-prompt';

export function formatCompareResponse(response: ParallelResponse): string {
  return response.responses
    .map(
      (result) =>
        `## ${result.provider} / ${result.model}\n${result.content}\n\n` +
        `Latency: ${String(result.latencyMs)} ms · Tokens: ${String(result.inputTokens ?? '—')} + ${String(result.outputTokens ?? '—')}`,
    )
    .join('\n\n');
}
