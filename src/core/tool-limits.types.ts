/** Every limit key. The user setting is `clawAI.limits.<key>`. */
export type ToolLimitKey =
  | 'searchTimeoutSeconds'
  | 'searchMaxFiles'
  | 'searchMaxMegabytes'
  | 'searchMaxMatches'
  | 'searchMaxFileKilobytes'
  | 'readMaxMegabytes'
  | 'listMaxEntries'
  | 'globMaxResults'
  | 'commandTimeoutSeconds'
  | 'commandMaxTimeoutSeconds'
  | 'commandOutputChars';

export type ToolLimitUnit =
  | 'seconds'
  | 'files'
  | 'megabytes'
  | 'matches'
  | 'kilobytes'
  | 'entries'
  | 'results'
  | 'characters';

export interface ToolLimitDefinition {
  readonly key: ToolLimitKey;
  readonly unit: ToolLimitUnit;
  readonly default: number;
  readonly min: number;
  readonly max: number;
  readonly reason: string;
}

/** The limits in the table's own units. */
export type ToolLimitRaw = Readonly<Record<ToolLimitKey, number>>;

/** The limits in the table's units plus the derived milliseconds and bytes, so callers never multiply by hand. */
export interface ToolLimitValues extends ToolLimitRaw {
  readonly searchTimeoutMs: number;
  readonly searchMaxBytes: number;
  readonly searchMaxFileBytes: number;
  readonly readMaxBytes: number;
  readonly commandTimeoutMs: number;
  readonly commandMaxTimeoutMs: number;
}
