import { MAX_KEPT_FILE_BYTES, MAX_KEPT_TOTAL_BYTES } from './change-order.constants';
import { contentHash } from './file-transaction';

import type { ChangeSegment, ChangeState, LedgerFile, RecordedChange } from './change-order.types';

export const MISSING_STATE: ChangeState = {
  key: 'missing',
  exists: false,
  isText: false,
  size: 0,
};

/** The text of a file, or nothing when it is binary. A byte order mark is dropped, as editors do. */
export function decodeText(bytes: Uint8Array): string | undefined {
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return text.includes('\0') ? undefined : text;
  } catch {
    return undefined;
  }
}

/**
 * The state of a file that holds these bytes.
 *
 * Text is compared without its byte order mark: an open editor reports the
 * file without it and the disk with it, and that is not a change.
 */
export function changeState(bytes: Uint8Array | undefined): ChangeState {
  if (bytes === undefined) return MISSING_STATE;
  const text = decodeText(bytes);
  return {
    key: contentHash(text ?? bytes),
    exists: true,
    isText: text !== undefined,
    size: bytes.byteLength,
    bytes,
  };
}

function withoutBytes(state: ChangeState): ChangeState {
  return { key: state.key, exists: state.exists, isText: state.isText, size: state.size };
}

/**
 * What the agent did to each file since the last run began.
 *
 * Only the first content before the agent and the last one after it are kept.
 * When somebody else edits a file between two agent edits, a new segment
 * starts, so their work is never shown, or undone, as the agent's.
 */
export class ChangeLedger {
  private readonly byId = new Map<string, LedgerFile>();

  get files(): readonly LedgerFile[] {
    return [...this.byId.values()];
  }

  clear(): void {
    this.byId.clear();
  }

  record(change: RecordedChange): void {
    if (change.before.key === change.after.key) return;
    const file = this.fileOf(change);
    const last = file.segments.at(-1);
    if (last?.keys.has(change.before.key) === true) {
      // Let go of first, so the content it replaces does not count against the limit.
      last.after = MISSING_STATE;
      last.after = this.kept(change.after);
      last.keys.add(change.after.key);
    } else {
      file.segments.push(this.segment(change));
    }
    if (change.renamedFrom === undefined) return;
    // A file moved twice came from where it was before the first move.
    file.renamedFrom = this.byId.get(change.renamedFrom)?.renamedFrom ?? change.renamedFrom;
  }

  private fileOf(change: RecordedChange): LedgerFile {
    const known = this.byId.get(change.id);
    if (known !== undefined) return known;
    const file: LedgerFile = {
      id: change.id,
      rootKey: change.rootKey,
      path: change.path,
      segments: [],
    };
    this.byId.set(change.id, file);
    return file;
  }

  private segment({ before, after }: RecordedChange): ChangeSegment {
    const segment: ChangeSegment = {
      before: this.kept(before),
      after: MISSING_STATE,
      keys: new Set([before.key, after.key]),
    };
    segment.after = this.kept(after, segment.before.bytes?.byteLength ?? 0);
    return segment;
  }

  /** The state, without its content when that would pass a memory limit. */
  private kept(state: ChangeState, pendingBytes = 0): ChangeState {
    if (state.bytes === undefined) return state;
    let total = pendingBytes + state.size;
    for (const { segments } of this.byId.values()) {
      for (const { before, after } of segments) {
        total += (before.bytes?.byteLength ?? 0) + (after.bytes?.byteLength ?? 0);
      }
    }
    return state.size > MAX_KEPT_FILE_BYTES || total > MAX_KEPT_TOTAL_BYTES
      ? withoutBytes(state)
      : state;
  }
}
