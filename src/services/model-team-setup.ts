import * as vscode from 'vscode';

import { pickAdvisor } from '../core/advisor';
import { MODEL_TEAM_MAX_HELPERS } from '../core/model-team.constants';

import { readModelTeamSettings, saveModelTeam } from './model-team-settings';
import { modelTeamCostLabel } from './model-team-wording';

import type { ModelCatalogEntry } from '../core/model-catalog';
import type { ModelTeamHelper } from '../core/model-team.types';

export function toModelTeamHelper(entry: ModelCatalogEntry): ModelTeamHelper {
  return {
    key: entry.key,
    provider: entry.provider,
    displayName: entry.displayName,
    ...(entry.costClass === undefined ? {} : { costClass: entry.costClass }),
  };
}

/** The best second opinion first, in the order the advisor already uses. */
function candidates(
  catalog: readonly ModelCatalogEntry[],
  primaryKey: string,
): ModelCatalogEntry[] {
  const others = catalog.filter((entry) => entry.key !== primaryKey);
  const best = pickAdvisor(catalog, primaryKey)?.key;
  return [...others].sort((left, right) => Number(right.key === best) - Number(left.key === best));
}

async function pickHelpers(
  catalog: readonly ModelCatalogEntry[],
  primaryKey: string,
): Promise<readonly ModelTeamHelper[] | undefined> {
  const current = new Set(readModelTeamSettings().helpers);
  const entries = candidates(catalog, primaryKey);
  if (entries.length === 0) {
    await vscode.window.showWarningMessage(vscode.l10n.t('No other model is available to help.'));
    return undefined;
  }
  const picked = await vscode.window.showQuickPick(
    entries.map((entry) => ({
      label: entry.displayName,
      description: `${entry.provider} · ${modelTeamCostLabel(entry.costClass)}`,
      picked: current.has(entry.key),
      helper: toModelTeamHelper(entry),
    })),
    {
      canPickMany: true,
      ignoreFocusOut: true,
      title: vscode.l10n.t('Choose up to {0} helper models', String(MODEL_TEAM_MAX_HELPERS)),
    },
  );
  if (picked === undefined) return undefined;
  if (picked.length > MODEL_TEAM_MAX_HELPERS) {
    await vscode.window.showWarningMessage(
      vscode.l10n.t('Choose up to {0} helper models', String(MODEL_TEAM_MAX_HELPERS)),
    );
    return undefined;
  }
  return picked.map((item) => item.helper);
}

/** The cost is said before anything is switched on, and "Change limits" switches nothing on. */
async function confirmCost(helpers: readonly ModelTeamHelper[]): Promise<boolean> {
  const { limits } = readModelTeamSettings();
  const turnOn = vscode.l10n.t('Turn on');
  const changeLimits = vscode.l10n.t('Change limits');
  const names = helpers.map(
    (helper) => `${helper.displayName} (${modelTeamCostLabel(helper.costClass)})`,
  );
  const answer = await vscode.window.showWarningMessage(
    vscode.l10n.t('Turn on the model team?'),
    {
      modal: true,
      detail: [
        names.join('\n'),
        vscode.l10n.t(
          'After each agent run that changes files, these models review the change and your own model decides on what they report. All of this uses your own plan or credit, on top of the run.',
        ),
        vscode.l10n.t(
          'Limits for one review: {0} helper calls, about {1} tokens, {2} rounds, {3} seconds.',
          String(limits.calls),
          String(limits.tokens),
          String(limits.rounds),
          String(limits.seconds),
        ),
        vscode.l10n.t('More models do not guarantee a better result.'),
      ].join('\n\n'),
    },
    turnOn,
    changeLimits,
  );
  if (answer === changeLimits) {
    await vscode.commands.executeCommand('workbench.action.openSettings', 'clawAI.modelTeam');
  }
  return answer === turnOn;
}

/** Choosing nobody turns the team off; closing any question changes nothing. */
export async function setUpModelTeam(input: {
  readonly catalog: readonly ModelCatalogEntry[];
  readonly primaryKey: string;
  readonly consent: (helper: ModelTeamHelper) => Promise<boolean>;
}): Promise<void> {
  const helpers = await pickHelpers(input.catalog, input.primaryKey);
  if (helpers === undefined) return;
  if (helpers.length === 0) {
    await saveModelTeam([], false);
    await vscode.window.showInformationMessage(vscode.l10n.t('The model team is off.'));
    return;
  }
  if (!(await confirmCost(helpers))) return;
  for (const helper of helpers) {
    if (!(await input.consent(helper))) return;
  }
  await saveModelTeam(
    helpers.map((helper) => helper.key),
    true,
  );
  await vscode.window.showInformationMessage(vscode.l10n.t('The model team is on.'));
}
