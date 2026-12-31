/** The optional run-start fields of a read-only run whose typed link the server may read. */
export interface OutsideReadingStart {
  readonly outsideReading: true;
  readonly readOnly: true;
  /** What the person typed: the only text a link is read from. */
  readonly clientIntent: string;
}
