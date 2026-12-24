import { z } from 'zod';

import { resolveToolLimits } from '../core/tool-limits';
import { TOOL_LIMIT_KEYS, TOOL_LIMIT_SETTING_PREFIX } from '../core/tool-limits.constants';

import { userSetting } from './feature-settings';

import type { ToolLimitValues } from '../core/tool-limits.types';

/**
 * The limits now, from the USER's own settings only (`clawAI.limits.<key>`), so a repository's
 * `.vscode/settings.json` can never raise one. Read at each call: a changed setting applies to the next call.
 */
export function currentToolLimits(): ToolLimitValues {
  const raw: Record<string, unknown> = {};
  for (const key of TOOL_LIMIT_KEYS) {
    raw[key] = userSetting(`${TOOL_LIMIT_SETTING_PREFIX}${key}`, z.unknown(), undefined);
  }
  return resolveToolLimits(raw);
}
