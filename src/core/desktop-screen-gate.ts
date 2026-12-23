import { z } from 'zod';

import { mentionsAny } from './desktop-screen-text';
import {
  DESKTOP_RULES,
  DESKTOP_SCREEN_TOOL_NAME,
  DESKTOP_STALE_FRAME_MS,
} from './desktop-screen.constants';

import type { DesktopOperation } from './desktop-screen.schema';
import type {
  DesktopAdmissionKind,
  DesktopBlockCode,
  DesktopRiskReason,
  DesktopTarget,
  DesktopVisionModel,
} from './desktop-screen.types';
import type { ModelCatalogEntry } from './model-catalog';

const organizationSchema = z
  .object({
    desktopUse: z.literal('allow'),
    allowedTools: z.array(z.string()).default([]),
  })
  .loose();

/**
 * Owner decision 2: a missing, unreadable or silent organization policy keeps the tool
 * off. Only the exact word `allow` opens it, and a tool list without it closes it again.
 */
export function organizationAllowsDesktop(policy: unknown): boolean {
  const parsed = organizationSchema.safeParse(policy);
  if (!parsed.success) return false;
  const { allowedTools } = parsed.data;
  return allowedTools.length === 0 || allowedTools.includes(DESKTOP_SCREEN_TOOL_NAME);
}

export interface DesktopGateInput {
  readonly released: boolean;
  readonly settingOn: boolean;
  readonly workspaceTrusted: boolean;
  readonly organizationPolicy: unknown;
  readonly planMode: boolean;
  readonly image: string;
}

/** Why the tool is off, or undefined when every gate is open. Asked again on every call. */
export function desktopBlock(input: DesktopGateInput): DesktopBlockCode | undefined {
  if (!input.released) return 'NOT_RELEASED';
  if (!input.settingOn) return 'SETTING_OFF';
  if (!input.workspaceTrusted) return 'WORKSPACE_UNTRUSTED';
  if (!organizationAllowsDesktop(input.organizationPolicy)) return 'ORGANIZATION_DENIED';
  if (input.planMode) return 'PLAN_MODE';
  return input.image === '' ? 'IMAGE_NOT_SET' : undefined;
}

const ADMISSION: Readonly<Record<DesktopOperation['operation'], DesktopAdmissionKind>> = {
  screenshot: 'screenshot',
  windows: 'other',
  tree: 'other',
  wait: 'other',
  stop: 'other',
  focus: 'input',
  move: 'input',
  scroll: 'input',
  click: 'input',
  drag: 'input',
  type: 'input',
  key: 'input',
};

export function desktopAdmissionKind(
  operation: DesktopOperation['operation'],
): DesktopAdmissionKind {
  return ADMISSION[operation];
}

export interface DesktopRiskInput {
  readonly operation: DesktopOperation['operation'];
  readonly target: DesktopTarget | undefined;
  readonly firstTyping: boolean;
  readonly frameAgeMs: number;
  readonly expectedWindow: boolean;
  readonly suspicious: boolean;
}

/** Why an action is one of the always-confirmed ones of section 7.4. Empty for a read. */
export function desktopRisks(input: DesktopRiskInput): readonly DesktopRiskReason[] {
  if (desktopAdmissionKind(input.operation) !== 'input') return [];
  const { target } = input;
  const named = target === undefined ? '' : `${target.name}\n${target.title}`;
  const checks: readonly (readonly [DesktopRiskReason, boolean])[] = [
    ['consequential-target', mentionsAny(named, DESKTOP_RULES.words.highRisk)],
    ['first-typing', input.operation === 'type' && input.firstTyping],
    ['stale-picture', input.frameAgeMs > DESKTOP_STALE_FRAME_MS],
    ['unexpected-window', !input.expectedWindow],
    ['suspicious-screen', input.suspicious],
  ];
  return checks.filter(([, applies]) => applies).map(([reason]) => reason);
}

/**
 * The model that would receive a screenshot, or undefined when none may.
 *
 * Stricter than `selectedModelAcceptsImages`: with automatic routing nobody can say
 * which provider gets the pixels, so there is nobody to ask consent for, and a model
 * the catalogue does not mark as seeing gets text only.
 */
export function desktopVisionModel(
  selection: Pick<ModelCatalogEntry, 'provider' | 'displayName' | 'supportsVision'> | undefined,
  modelIsPinned: boolean,
  zeroRetention: boolean,
): DesktopVisionModel | undefined {
  if (selection === undefined || !modelIsPinned || zeroRetention) return undefined;
  return selection.supportsVision
    ? { provider: selection.provider, model: selection.displayName }
    : undefined;
}
