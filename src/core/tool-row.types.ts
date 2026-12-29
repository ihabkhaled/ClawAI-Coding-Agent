/**
 * The kinds of call a timeline row can show.
 *
 * A closed set, because the row's verb, colour and grouping are chosen from
 * it: an open string would compile, render unstyled, and be found by nobody.
 * `other` is a real answer rather than a placeholder, so a new tool appears
 * on the next line of the stream instead of disappearing.
 */
export type ToolKind =
  | 'read'
  | 'search'
  | 'list'
  | 'edit'
  | 'create'
  | 'delete'
  | 'rename'
  | 'run'
  | 'web'
  | 'browser'
  | 'git'
  | 'agent'
  | 'other';

/**
 * What one row of the timeline says about a call, before it is put into words.
 *
 * Deliberately not prose: this module is pure and the extension renders in
 * thirteen languages, so a sentence built here would be English only. `kind`
 * chooses the verb, `subject` and `title` are facts, and the words belong to
 * whoever is displaying them.
 */
export interface ToolRowDescription {
  /** Which verb, colour and group the row is shown with. */
  readonly kind: ToolKind;
  /** What the call is about, on one line: a basename, a query, a command. */
  readonly subject: string;
  /** The whole subject, for the row's tooltip: the full path rather than its basename. */
  readonly title: string;
  /** Lines covered, as `1-40` with no words around them; empty when unknown. */
  readonly range: string;
  /** How many further subjects the call carried, for "and 3 more". */
  readonly more: number;
}
