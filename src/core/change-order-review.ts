import { changedLineCount, orderChanges } from './change-order';
import { decodeText } from './change-order-ledger';
import { MAX_OPENED_BYTES, MAX_OPENED_FILES } from './change-order.constants';
import { contentHash } from './file-transaction';

import type {
  ChangeReview,
  ChangeState,
  CurrentFile,
  LedgerFile,
  ReviewRow,
  UndoRefusal,
  UndoUnit,
} from './change-order.types';
import type { FileTransactionOperation } from './file-transaction';

type CurrentFiles = ReadonlyMap<string, CurrentFile>;
type UndoStep = FileTransactionOperation | UndoRefusal;

function isEditedElsewhere(file: LedgerFile, current: CurrentFile | undefined): boolean {
  const last = file.segments.at(-1);
  if (file.segments.length !== 1 || current === undefined) return true;
  return last?.keys.has(current.state.key) !== true;
}

/** Taken back already, or changed and changed back: there is nothing left to show. */
function isBackToStart(file: LedgerFile, current: CurrentFile | undefined): boolean {
  return file.segments.length === 1 && file.segments[0]?.before.key === current?.state.key;
}

function isOpenable(state: ChangeState): boolean {
  if (!state.exists) return true;
  return state.isText && state.bytes !== undefined && state.size <= MAX_OPENED_BYTES;
}

/** The text of one side, empty when the file is not there. */
export function stateText(state: ChangeState): string {
  return state.bytes === undefined ? '' : (decodeText(state.bytes) ?? '');
}

function row(
  file: LedgerFile,
  before: ChangeState,
  after: ChangeState,
  live: boolean,
): ReviewRow | undefined {
  if (!isOpenable(before) || !isOpenable(after)) return undefined;
  const weight = changedLineCount(stateText(before), stateText(after));
  return { id: file.id, path: file.path, before, after, live, weight };
}

/** The diffs of one file: one for each stretch of agent edits, or `undefined` for one that cannot open. */
function fileRows(
  file: LedgerFile,
  current: CurrentFile | undefined,
  original: ChangeState | undefined,
): (ReviewRow | undefined)[] {
  return file.segments.flatMap((segment, index) => {
    const isLast = index === file.segments.length - 1;
    // Undone in part: the file holds an earlier content the agent wrote.
    const live = isLast && current !== undefined && segment.keys.has(current.state.key);
    const after = live ? current.state : segment.after;
    if (after.key === segment.before.key) return [];
    return [row(file, original ?? segment.before, after, live)];
  });
}

/** Whether the moved-from file is a single-step file that is gone now, as the agent left it. */
function isMovedAway(
  source: LedgerFile | undefined,
  file: LedgerFile,
  current: CurrentFiles,
): boolean {
  const now = source === undefined ? undefined : current.get(source.id);
  return (
    source?.segments.length === 1 &&
    source.rootKey === file.rootKey &&
    source.segments[0]?.before.exists === true &&
    now?.state.exists === false
  );
}

/** The file this one was moved from, when both ends are still as the agent left them. */
function renameSource(
  file: LedgerFile,
  files: ReadonlyMap<string, LedgerFile>,
  current: CurrentFiles,
): LedgerFile | undefined {
  if (file.renamedFrom === undefined || current.get(file.id)?.state.exists !== true) {
    return undefined;
  }
  const source = files.get(file.renamedFrom);
  const isIntact =
    isMovedAway(source, file, current) &&
    file.segments.length === 1 &&
    file.segments[0]?.before.exists === false;
  return isIntact ? source : undefined;
}

/** The one operation that gives a file back the content it had before the run. */
function undoStep(file: LedgerFile, current: CurrentFile | undefined): UndoStep {
  const start = file.segments[0]?.before;
  if (start === undefined || current === undefined || isEditedElsewhere(file, current)) {
    return 'edited-elsewhere';
  }
  const { rootKey, path } = file;
  const { hash } = current;
  if (!start.exists) {
    return hash === null ? 'edited-elsewhere' : { kind: 'delete', rootKey, path, beforeHash: hash };
  }
  if (start.bytes === undefined) return 'no-copy';
  if (!current.state.exists) {
    // Written as bytes, so a binary file and a byte order mark come back exactly.
    return {
      kind: 'artifact',
      rootKey,
      path,
      mimeType: 'application/octet-stream',
      sizeBytes: start.bytes.byteLength,
      contentHash: contentHash(start.bytes),
      provenance: 'Restored by undo in the ClawAI change review',
      contentBase64: Buffer.from(start.bytes).toString('base64'),
    };
  }
  const text = decodeText(start.bytes);
  if (text === undefined) return 'no-copy';
  return { kind: 'update', rootKey, path, content: text, beforeHash: hash };
}

function undoUnit(
  file: LedgerFile,
  source: LedgerFile | undefined,
  current: CurrentFiles,
): UndoUnit {
  const steps = [file, ...(source === undefined ? [] : [source])].map((part) =>
    undoStep(part, current.get(part.id)),
  );
  const refusal = steps.find((step) => typeof step === 'string');
  const operations = steps.filter((step) => typeof step !== 'string');
  return {
    id: file.id,
    path: file.path,
    rootKey: file.rootKey,
    ...(refusal === undefined ? { operations } : { refusal, operations: [] }),
  };
}

/** Compares what the agent did with the files as they are now. `current` lacks a file it could not read. */
export function buildChangeReview(
  recorded: readonly LedgerFile[],
  current: CurrentFiles,
): ChangeReview {
  const files = new Map(recorded.map((file) => [file.id, file]));
  const sources = new Map<string, LedgerFile>();
  for (const file of recorded) {
    const source = renameSource(file, files, current);
    if (source !== undefined) sources.set(file.id, source);
  }
  const moved = new Set([...sources.values()].map((source) => source.id));
  const changed = recorded.filter(
    (file) => !moved.has(file.id) && !isBackToStart(file, current.get(file.id)),
  );
  const rows: ReviewRow[] = [];
  const unopened = new Set<string>();
  for (const file of changed) {
    const original = sources.get(file.id)?.segments[0]?.before;
    for (const entry of fileRows(file, current.get(file.id), original)) {
      if (entry === undefined) unopened.add(file.path);
      else rows.push(entry);
    }
  }
  const ordered = orderChanges(rows);
  for (const { path } of ordered.splice(MAX_OPENED_FILES)) unopened.add(path);
  return {
    rows: ordered,
    unopened: [...unopened],
    editedElsewhere: changed
      .filter((file) => isEditedElsewhere(file, current.get(file.id)))
      .map((file) => file.path),
    units: orderChanges(changed.map((file) => ({ path: file.path, weight: 0, file }))).map(
      ({ file }) => undoUnit(file, sources.get(file.id), current),
    ),
  };
}
