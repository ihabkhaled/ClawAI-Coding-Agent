export type JsonRecord = Readonly<Record<string, unknown>>;

/** A schema whose every keyword this runner knows how to check. */
export interface OutputSchema {
  readonly root: JsonRecord;
}
