import * as vscode from 'vscode';
import { z } from 'zod';

import {
  MODEL_TEAM_DEFAULT_LIMITS,
  MODEL_TEAM_LIMIT_RANGES,
  MODEL_TEAM_MAX_HELPERS,
} from '../core/model-team.constants';

import { userSetting } from './feature-settings';

import type { ModelTeamSettings } from './model-team-settings.types';

const helpersSchema = z.array(z.string().min(1).max(300)).max(MODEL_TEAM_MAX_HELPERS);

function limit(key: string, name: keyof typeof MODEL_TEAM_LIMIT_RANGES): number {
  const { minimum, maximum } = MODEL_TEAM_LIMIT_RANGES[name];
  const schema = z.number().int().min(minimum).max(maximum);
  return userSetting(key, schema, MODEL_TEAM_DEFAULT_LIMITS[name]);
}

/** The user's own settings; a repository cannot switch this on, add a helper or raise a limit. */
export function readModelTeamSettings(): ModelTeamSettings {
  return {
    enabled: userSetting('modelTeam.enabled', z.boolean(), false),
    helpers: userSetting('modelTeam.helpers', helpersSchema, []),
    limits: {
      calls: limit('modelTeam.maxCalls', 'calls'),
      tokens: limit('modelTeam.maxTokens', 'tokens'),
      rounds: limit('modelTeam.maxRounds', 'rounds'),
      seconds: limit('modelTeam.maxSeconds', 'seconds'),
    },
  };
}

export async function saveModelTeam(helpers: readonly string[], enabled: boolean): Promise<void> {
  const configuration = vscode.workspace.getConfiguration('clawAI');
  const target = vscode.ConfigurationTarget.Global;
  // Helpers first: if the second write fails the feature is still off.
  if (enabled) await configuration.update('modelTeam.helpers', [...helpers], target);
  await configuration.update('modelTeam.enabled', enabled, target);
}
