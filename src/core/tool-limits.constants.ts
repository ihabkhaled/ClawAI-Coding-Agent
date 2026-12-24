import type { ToolLimitDefinition, ToolLimitKey } from './tool-limits.types';

/** One table for every user-changeable search, read, list and command limit. Defaults are the numbers the tools always used. */
export const TOOL_LIMIT_TABLE: readonly ToolLimitDefinition[] = [
  {
    key: 'searchTimeoutSeconds',
    unit: 'seconds',
    default: 20,
    min: 5,
    max: 120,
    reason: 'How long one search or file listing may run before it answers with what it has.',
  },
  {
    key: 'searchMaxFiles',
    unit: 'files',
    default: 5_000,
    min: 100,
    max: 50_000,
    reason: 'How many files one search may open.',
  },
  {
    key: 'searchMaxMegabytes',
    unit: 'megabytes',
    default: 32,
    min: 1,
    max: 256,
    reason: 'How much text one search may read in total.',
  },
  {
    key: 'searchMaxMatches',
    unit: 'matches',
    default: 100,
    min: 10,
    max: 1_000,
    reason: 'How many matching lines a search returns.',
  },
  {
    key: 'searchMaxFileKilobytes',
    unit: 'kilobytes',
    default: 1_024,
    min: 64,
    max: 16_384,
    reason: 'Files bigger than this are skipped by a search.',
  },
  {
    key: 'readMaxMegabytes',
    unit: 'megabytes',
    default: 5,
    min: 1,
    max: 50,
    reason: 'The biggest file the read tool opens.',
  },
  {
    key: 'listMaxEntries',
    unit: 'entries',
    default: 400,
    min: 50,
    max: 5_000,
    reason: 'How many entries a folder listing returns.',
  },
  {
    key: 'globMaxResults',
    unit: 'results',
    default: 500,
    min: 50,
    max: 5_000,
    reason: 'How many paths a file-name pattern returns.',
  },
  {
    key: 'commandTimeoutSeconds',
    unit: 'seconds',
    default: 120,
    min: 10,
    max: 1_800,
    reason: 'How long a command runs when the model gives no time.',
  },
  {
    key: 'commandMaxTimeoutSeconds',
    unit: 'seconds',
    default: 1_800,
    min: 60,
    max: 7_200,
    reason: 'The longest time any command may be given.',
  },
  {
    key: 'commandOutputChars',
    unit: 'characters',
    default: 24_000,
    min: 4_000,
    max: 48_000,
    reason: 'How much command output is returned to the model.',
  },
];

export const TOOL_LIMIT_KEYS: readonly ToolLimitKey[] = TOOL_LIMIT_TABLE.map((entry) => entry.key);

export const TOOL_LIMIT_SETTING_PREFIX = 'limits.';
