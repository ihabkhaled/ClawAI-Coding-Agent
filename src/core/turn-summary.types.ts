/** One row of the changed-files box. The counts are absent for a file that cannot be read as text. */
export interface TurnSummaryFile {
  readonly path: string;
  readonly added?: number;
  readonly removed?: number;
}

export interface TurnSummary {
  readonly files: readonly TurnSummaryFile[];
  readonly added: number;
  readonly removed: number;
}
