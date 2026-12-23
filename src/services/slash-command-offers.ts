import { PANEL_COMMAND_NAMES } from '../core/panel-commands.constants';

import { panelCommandDescriptions } from './panel-command-l10n';
import {
  MAX_OFFER_DESCRIPTION_CHARS,
  MAX_OFFERED_COMMANDS,
} from './slash-command-offers.constants';

import type { SkillDefinition } from '../core/skill-definition.types';
import type { SlashCommandOffer } from './slash-command-offers.types';

/**
 * What the panel needs to know about each command: its description, and whether
 * the panel runs it. A skill in the user's own profile with the name of a panel
 * command wins, so that name is sent as a message like any other skill.
 */
export function slashCommandOffers(
  skills: readonly SkillDefinition[],
): readonly SlashCommandOffer[] {
  const own = new Set(skills.map(({ name }) => name));
  const descriptions = panelCommandDescriptions();
  return [
    ...PANEL_COMMAND_NAMES.filter((name) => !own.has(name)).map((name) => ({
      name,
      description: descriptions[name] ?? '',
      panel: true,
    })),
    ...skills.map(({ name, description }) => ({
      name,
      description: description.slice(0, MAX_OFFER_DESCRIPTION_CHARS),
      panel: false,
    })),
  ].slice(0, MAX_OFFERED_COMMANDS);
}
