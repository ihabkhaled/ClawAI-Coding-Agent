/**
 * Choices of model, run size and model effort that a folder's own settings file can name.
 *
 * They decide what a run costs, so a cloned repository must not be able to
 * pick them silently. A value named at workspace or folder scope applies only
 * once the person has said yes to exactly that value in this workspace; the
 * extension's own saves from the pickers count as that yes.
 */
export const FOLDER_CHOICE_KEYS = [
  'effortMode',
  'modelEffort',
  'routingMode',
  'selectedModel',
  'fallbackModels',
] as const;

export type FolderChoiceKey = (typeof FOLDER_CHOICE_KEYS)[number];

/** What `WorkspaceConfiguration.inspect` reports, reduced to what is needed. */
export interface FolderChoiceInspection {
  readonly globalValue?: unknown;
  readonly defaultValue?: unknown;
  readonly workspaceValue?: unknown;
  readonly workspaceFolderValue?: unknown;
}

/** The person's answers, by key: the exact value they said yes or no to, as JSON. */
export interface FolderChoiceRecord {
  readonly accepted: Readonly<Partial<Record<FolderChoiceKey, string>>>;
  readonly declined: Readonly<Partial<Record<FolderChoiceKey, string>>>;
}

export interface NamedFolderChoice {
  readonly key: FolderChoiceKey;
  readonly value: unknown;
  /** The same as JSON: what an answer is matched against. */
  readonly json: string;
}

export const EMPTY_FOLDER_CHOICES: FolderChoiceRecord = { accepted: {}, declined: {} };

/** A stored record that is not the expected shape is no record: nothing was ever said yes to. */
export function readFolderChoiceRecord(stored: unknown): FolderChoiceRecord {
  if (typeof stored !== 'object' || stored === null) return EMPTY_FOLDER_CHOICES;
  const { accepted, declined } = stored as Record<string, unknown>;
  return { accepted: answers(accepted), declined: answers(declined) };
}

function answers(value: unknown): Partial<Record<FolderChoiceKey, string>> {
  if (typeof value !== 'object' || value === null) return {};
  const entries = Object.entries(value).filter(
    ([key, json]) => FOLDER_CHOICE_KEYS.some((known) => known === key) && typeof json === 'string',
  );
  return Object.fromEntries(entries);
}

/** The value this folder's settings name, the folder's own over the workspace's. */
export function namedValue(inspected: FolderChoiceInspection | undefined): unknown {
  return inspected?.workspaceFolderValue ?? inspected?.workspaceValue;
}

/** What the person's own settings give, without any folder. */
export function ownValue(inspected: FolderChoiceInspection | undefined): unknown {
  return inspected?.globalValue ?? inspected?.defaultValue;
}

/** Every choice a folder names that differs from what the person's own settings give. */
export function namedFolderChoices(
  inspect: (key: FolderChoiceKey) => FolderChoiceInspection | undefined,
): NamedFolderChoice[] {
  const named: NamedFolderChoice[] = [];
  for (const key of FOLDER_CHOICE_KEYS) {
    const inspected = inspect(key);
    const value = namedValue(inspected);
    if (value === undefined) continue;
    const json = JSON.stringify(value);
    if (json === JSON.stringify(ownValue(inspected))) continue;
    named.push({ key, value, json });
  }
  return named;
}

/** Whether the value a folder names may be used: only after a yes to exactly that value. */
export function folderChoiceApplies(
  record: FolderChoiceRecord,
  key: FolderChoiceKey,
  value: unknown,
): boolean {
  return record.accepted[key] === JSON.stringify(value);
}

/** The named choices nobody has answered yet; a declined one is not asked about again. */
export function pendingFolderChoices(
  named: readonly NamedFolderChoice[],
  record: FolderChoiceRecord,
): NamedFolderChoice[] {
  return named.filter(
    (choice) =>
      record.accepted[choice.key] !== choice.json && record.declined[choice.key] !== choice.json,
  );
}

/** The record after a yes or a no to these choices. */
export function answerFolderChoices(
  record: FolderChoiceRecord,
  choices: readonly NamedFolderChoice[],
  accept: boolean,
): FolderChoiceRecord {
  const into = accept ? 'accepted' : 'declined';
  const added = Object.fromEntries(choices.map((choice) => [choice.key, choice.json]));
  return { ...record, [into]: { ...record[into], ...added } };
}
