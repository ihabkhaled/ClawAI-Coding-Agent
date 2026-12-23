import * as vscode from 'vscode';

import { PLATFORM_CATALOG } from '../core/platforms/platform-catalog';
import { PLATFORM_WORKFLOWS } from '../core/platforms/workflows/platform-workflow-recipes';
import { platformsForSlot } from '../core/platforms/workflows/platform-workflow-slots';
import { WORKFLOW_INPUT_LIMIT } from '../core/platforms/workflows/platform-workflow.constants';

import { workflowInputPrompts, workflowTitles } from './platform-workflow-labels';
import { workflowServers } from './platform-workflow-servers';
import { CONNECT_PLATFORM_COMMAND, WORKFLOW_SHOWN_PLATFORMS } from './platform-workflow.constants';

import type { PlatformEntry } from '../core/platforms/platform-catalog.types';
import type {
  WorkflowAnswer,
  WorkflowChoice,
  WorkflowRecipe,
  WorkflowSlot,
} from '../core/platforms/workflows/platform-workflow.types';
import type { RecipeItem, SlotItem } from './platform-workflow-picks.types';
import type { WorkflowServers, WorkflowServersHost } from './platform-workflow-servers.types';

function recipeDetail(recipe: WorkflowRecipe): string {
  const platforms = recipe.slots.flatMap((slot) => platformsForSlot(slot, PLATFORM_CATALOG));
  const names = new Set(platforms.map(({ name }) => name));
  const shown = [...names].slice(0, WORKFLOW_SHOWN_PLATFORMS).join(', ');
  const list = names.size > WORKFLOW_SHOWN_PLATFORMS ? `${shown}, ...` : shown;
  if (list === '') return '';
  return recipe.slots.some(({ access }) => access === 'write')
    ? vscode.l10n.t('May write, each time with your approval. Works with: {0}', list)
    : vscode.l10n.t('Only reads from platforms. Works with: {0}', list);
}

export async function pickRecipe(): Promise<WorkflowRecipe | undefined> {
  const titles = workflowTitles();
  const items = PLATFORM_WORKFLOWS.map((recipe): RecipeItem => ({
    label: titles[recipe.id],
    detail: recipeDetail(recipe),
    recipe,
  }));
  const picked = await vscode.window.showQuickPick(items, {
    title: vscode.l10n.t('Choose a platform workflow'),
    matchOnDetail: true,
    ignoreFocusOut: true,
  });
  return picked?.recipe;
}

function useItem(label: string, server: string, description: string): SlotItem {
  return { label, description, action: { kind: 'use', server } };
}

function absentItem({ id, name, summary }: PlatformEntry, servers: WorkflowServers): SlotItem {
  if (servers.refused.has(id)) {
    return {
      label: name,
      description: vscode.l10n.t('Blocked by a policy'),
      action: { kind: 'refused', name },
    };
  }
  return {
    label: name,
    description: vscode.l10n.t('Not connected: choose it to connect it now'),
    detail: summary,
    action: { kind: 'connect', id, name },
  };
}

/** Usable platforms first, then the user's other servers, then what can be connected. */
function slotItems(slot: WorkflowSlot, servers: WorkflowServers): SlotItem[] {
  const platforms = platformsForSlot(slot, PLATFORM_CATALOG);
  const known = new Set(platforms.map(({ id }) => id));
  const connected = vscode.l10n.t('Connected');
  const other = vscode.l10n.t('Another server from your settings');
  const items = [
    ...platforms
      .filter(({ id }) => servers.ready.has(id))
      .map(({ id, name }) => useItem(name, id, connected)),
    ...[...servers.ready]
      .filter((name) => !known.has(name))
      .map((name) => useItem(name, name, other)),
    ...platforms
      .filter(({ id }) => !servers.ready.has(id))
      .map((entry) => absentItem(entry, servers)),
  ];
  if (slot.optional === true) {
    items.push({
      label: vscode.l10n.t('Continue without this platform'),
      action: { kind: 'skip' },
    });
  }
  return items;
}

/** Opens the connect command for one platform; true when the user's settings now hold it. */
async function connect(
  host: WorkflowServersHost,
  { id, name }: { readonly id: string; readonly name: string },
): Promise<boolean> {
  await vscode.commands.executeCommand(CONNECT_PLATFORM_COMMAND, id);
  if ((await workflowServers(host)).ready.has(id)) return true;
  await vscode.window.showWarningMessage(
    vscode.l10n.t('{0} is not connected, so the workflow was not started.', name),
  );
  return false;
}

/** `undefined` stops the workflow; `skipped` leaves an optional platform out. */
async function fillSlot(
  host: WorkflowServersHost,
  slot: WorkflowSlot,
  title: string,
): Promise<WorkflowChoice | 'skipped' | undefined> {
  const items = slotItems(slot, await workflowServers(host));
  if (!items.some(({ action }) => action.kind !== 'skip')) {
    if (slot.optional === true) return 'skipped';
    await vscode.window.showWarningMessage(
      vscode.l10n.t('No platform for this workflow is available. Connect one, then try again.'),
    );
    return undefined;
  }
  const picked = await vscode.window.showQuickPick(items, {
    title,
    placeHolder:
      slot.access === 'write'
        ? vscode.l10n.t('Choose the platform to write to. Every write asks you first.')
        : vscode.l10n.t('Choose the platform to read from'),
    ignoreFocusOut: true,
  });
  if (picked === undefined) return undefined;
  const { action } = picked;
  switch (action.kind) {
    case 'use':
      return { slot, server: action.server };
    case 'skip':
      return 'skipped';
    case 'connect':
      return (await connect(host, action)) ? { slot, server: action.id } : undefined;
    case 'refused':
      await vscode.window.showWarningMessage(
        vscode.l10n.t('A policy of your organization or this project blocks {0}.', action.name),
      );
      return undefined;
  }
}

export async function pickPlatforms(
  host: WorkflowServersHost,
  recipe: WorkflowRecipe,
): Promise<readonly WorkflowChoice[] | undefined> {
  const title = workflowTitles()[recipe.id];
  const choices: WorkflowChoice[] = [];
  for (const slot of recipe.slots) {
    const choice = await fillSlot(host, slot, title);
    if (choice === undefined) return undefined;
    if (choice !== 'skipped') choices.push(choice);
  }
  return choices;
}

function inputProblem(value: string, optional: boolean): string | undefined {
  const { length } = value.trim();
  if (length === 0 && !optional) return vscode.l10n.t('Enter a value to continue.');
  return length > WORKFLOW_INPUT_LIMIT
    ? vscode.l10n.t('Use at most {0} characters.', String(WORKFLOW_INPUT_LIMIT))
    : undefined;
}

/** Asks the recipe's inputs one by one; Escape in any of them stops the workflow. */
export async function askInputs(
  recipe: WorkflowRecipe,
): Promise<readonly WorkflowAnswer[] | undefined> {
  const prompts = workflowInputPrompts();
  const title = workflowTitles()[recipe.id];
  const answers: WorkflowAnswer[] = [];
  for (const { id, optional = false } of recipe.inputs) {
    const value = await vscode.window.showInputBox({
      title,
      prompt: prompts[id],
      ...(optional ? { placeHolder: vscode.l10n.t('Optional: press Enter to skip') } : {}),
      ignoreFocusOut: true,
      validateInput: (candidate) => inputProblem(candidate, optional),
    });
    if (value === undefined) return undefined;
    answers.push({ id, value });
  }
  return answers;
}
