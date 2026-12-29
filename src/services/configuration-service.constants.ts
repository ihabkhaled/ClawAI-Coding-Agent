/** Where the Approval selector's per-workspace choice is kept; no repository file can write it. */
export const PERMISSION_CHOICE_KEY = 'clawAI.permissionModeChoice.v1';
export const BYPASS_ACCEPTED_KEY = ['clawAI', 'bypassPermissionsAccepted', 'v1'].join('.');
/** Set once the settings value naming Bypass has been noticed, until it is removed. */
export const BYPASS_SEEN_KEY = ['clawAI', 'bypassPermissionsSeen', 'v1'].join('.');
/** Set when the warning for the settings value was declined, until that value is removed. */
export const BYPASS_DECLINED_KEY = ['clawAI', 'bypassPermissionsDeclined', 'v1'].join('.');
export const AGENT_MODE_CHOICE_KEY = 'clawAI.agentModeChoice.v1';
export const ROUTING_MODE_CHOICE_KEY = 'clawAI.routingModeChoice.v1';
/** The person's yes or no to model and effort choices a folder's settings name. Workspace-private. */
export const FOLDER_CHOICES_KEY = 'clawAI.folderChoices.v1';

/**
 * The declared range of each numeric setting, the same numbers as `contributes.configuration`
 * in package.json (a settings.json file is not checked against them by the editor).
 */
// invariant(schema): mirrors the package.json minimum and maximum of each key.
export const NUMBER_SETTING_RANGES = {
  requestTimeoutMs: { min: 1_000, max: 300_000 },
  maxContextBytes: { min: 1_000, max: 2_000_000 },
  maxContextFiles: { min: 1, max: 200 },
  historyLimit: { min: 5, max: 500 },
} as const;
