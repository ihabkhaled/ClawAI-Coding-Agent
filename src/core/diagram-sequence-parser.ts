import { wrapLabel } from './diagram-drawing';
import {
  DIAGRAM_MAX_LABEL_LINES,
  DIAGRAM_MAX_SOURCE_LENGTH,
  DIAGRAM_MAX_STATEMENT_LENGTH,
  SEQUENCE_MAX_EVENTS,
  SEQUENCE_MAX_FRAME_DEPTH,
  SEQUENCE_MAX_PARTICIPANTS,
} from './diagram.constants';

import type {
  SequenceDiagram,
  SequenceEvent,
  SequenceHead,
  SequenceParticipant,
} from './diagram-sequence.types';

const PARTICIPANT_PATTERN = /^(?:participant|actor)[ \t]+(\S.*)$/u;
const NAME_PATTERN = /^[\p{L}\p{N}_][\p{L}\p{N}_ .-]*$/u;
/** Message arrows in the order they win at one position; an x arrow also needs no word character after it. */
const MESSAGE_ARROWS: readonly string[] = ['-->>', '->>', '--x', '-x', '--)', '-)', '-->', '->'];
const WORD_START_PATTERN = /^[\p{L}\p{N}_]/u;
const TIGHT_CROSS_PATTERN = /--?x/u;
const NOTE_PATTERN = /^note[ \t]+(over|left of|right of)[ \t]+([^:]+):(.*)$/iu;
const ACTIVATION_PATTERN = /^(?:de)?activate[ \t]+\S/u;
const FRAME_START_PATTERN = /^(loop|opt|alt|par)(?:[ \t]+(.*))?$/u;
const FRAME_SPLIT_PATTERN = /^(else|and)(?:[ \t]+(.*))?$/u;

const ARROW_HEADS: Readonly<Record<string, SequenceHead>> = {
  ')': 'open',
  '->': 'none',
  '>>': 'arrow',
  x: 'cross',
};

function matchesArrowAt(route: string, index: number, arrow: string): boolean {
  if (!route.startsWith(arrow, index)) return false;
  return !arrow.endsWith('x') || !WORD_START_PATTERN.test(route.slice(index + arrow.length));
}

/** The leftmost message arrow as its text and position; the tight cross is the last resort. */
function findMessageArrow(route: string): readonly [string, number] | null {
  for (let index = 0; index < route.length; index += 1) {
    const mark = MESSAGE_ARROWS.find((arrow) => matchesArrowAt(route, index, arrow));
    if (mark !== undefined) return [mark, index];
  }
  const tight = TIGHT_CROSS_PATTERN.exec(route);
  return tight === null ? null : [tight[0], tight.index];
}

/** Reads the supported subset of a Mermaid sequence diagram, or `null` when anything is outside it. */
export function parseSequenceDiagram(source: string): SequenceDiagram | null {
  if (source.length > DIAGRAM_MAX_SOURCE_LENGTH) return null;
  const lines = source.split(/\r?\n/u).map((line) => line.trim());
  if (lines.some((line) => line.startsWith('%%{') || line.length > DIAGRAM_MAX_STATEMENT_LENGTH)) {
    return null;
  }
  const statements = lines.filter((line) => line !== '' && !line.startsWith('%%'));
  if (!/^sequenceDiagram;?$/u.test(statements[0] ?? '')) return null;
  const reader = new SequenceReader();
  return statements.slice(1).every((statement) => reader.read(statement)) ? reader.finish() : null;
}

class SequenceReader {
  private readonly participants: SequenceParticipant[] = [];
  private readonly events: SequenceEvent[] = [];
  private readonly openFrames: string[] = [];
  private messageNumber = 0;
  private numbered = false;

  /** False when the statement is outside the subset or the diagram has grown past its limits. */
  read(statement: string): boolean {
    const known = this.readSetting(statement) || this.readFrame(statement);
    return (
      (known || this.readNote(statement) || this.readMessage(statement)) &&
      this.participants.length <= SEQUENCE_MAX_PARTICIPANTS &&
      this.events.length <= SEQUENCE_MAX_EVENTS
    );
  }

  finish(): SequenceDiagram | null {
    return this.openFrames.length === 0 && this.participants.length > 0
      ? { events: this.events, participants: this.participants }
      : null;
  }

  private readSetting(statement: string): boolean {
    if (statement === 'autonumber') {
      this.numbered = true;
      return true;
    }
    // Activation bars only decorate a lifeline; every message is still drawn without them.
    if (ACTIVATION_PATTERN.test(statement) && !statement.includes(':')) return true;
    const declared = PARTICIPANT_PATTERN.exec(statement)?.[1];
    if (declared === undefined || declared.includes('@{')) return false;
    const split = declared.search(/[ \t]as[ \t]/u);
    const id = split < 0 ? declared : declared.slice(0, split);
    return this.declare(id.trim(), split < 0 ? id : declared.slice(split + 4));
  }

  private declare(id: string, label: string): boolean {
    const lines = wrapLabel(label.trim());
    if (!NAME_PATTERN.test(id) || lines.length > DIAGRAM_MAX_LABEL_LINES) return false;
    if (this.participants.some((participant) => participant.id === id)) return false;
    this.participants.push({ id, lines });
    return true;
  }

  /** The column of a participant; one that was never declared joins at the end, or -1 for no name. */
  private column(rawName: string): number {
    const id = rawName.trim();
    const known = this.participants.findIndex((participant) => participant.id === id);
    if (known >= 0) return known;
    return this.declare(id, id) ? this.participants.length - 1 : -1;
  }

  private readFrame(statement: string): boolean {
    if (statement === 'end') {
      this.events.push({ kind: 'frame-end' });
      return this.openFrames.pop() !== undefined;
    }
    const started = FRAME_START_PATTERN.exec(statement);
    const split = started === null ? FRAME_SPLIT_PATTERN.exec(statement) : null;
    const [, keyword, condition = ''] = started ?? split ?? [];
    if (keyword === undefined) return false;
    const label = condition === '' ? keyword : `${keyword}: ${condition}`;
    if (wrapLabel(label).length !== 1) return false;
    if (started !== null) {
      this.openFrames.push(keyword);
      this.events.push({ kind: 'frame-start', label });
      return this.openFrames.length <= SEQUENCE_MAX_FRAME_DEPTH;
    }
    this.events.push({ kind: 'frame-split', label });
    return this.openFrames.at(-1) === (keyword === 'else' ? 'alt' : 'par');
  }

  private readNote(statement: string): boolean {
    const [, where, names, text] = NOTE_PATTERN.exec(statement) ?? [];
    if (where === undefined || names === undefined || text === undefined) return false;
    const columns = names.split(',').map((name) => this.column(name));
    const lines = wrapLabel(text.trim());
    const side = where.toLowerCase().startsWith('left')
      ? 'left'
      : where.toLowerCase() === 'over'
        ? 'over'
        : 'right';
    this.events.push({
      first: Math.min(...columns),
      kind: 'note',
      last: Math.max(...columns),
      lines,
      side,
    });
    return (
      !columns.includes(-1) &&
      columns.length <= (side === 'over' ? 2 : 1) &&
      lines.length <= DIAGRAM_MAX_LABEL_LINES
    );
  }

  private readMessage(statement: string): boolean {
    const colon = statement.indexOf(':');
    if (colon < 0) return false;
    const route = statement.slice(0, colon);
    const arrow = findMessageArrow(route);
    if (arrow === null) return false;
    const [mark, markIndex] = arrow;
    const from = this.column(route.slice(0, markIndex));
    const to = this.column(route.slice(markIndex + mark.length).replace(/^[ \t]*[+-]/u, ''));
    this.messageNumber += 1;
    const text = statement.slice(colon + 1).trim();
    const lines = wrapLabel(this.numbered ? `${String(this.messageNumber)}. ${text}` : text);
    const head = ARROW_HEADS[mark.slice(-1)] ?? ARROW_HEADS[mark.slice(-2)];
    if (from < 0 || to < 0 || head === undefined || lines.length > DIAGRAM_MAX_LABEL_LINES) {
      return false;
    }
    this.events.push({ dashed: mark.startsWith('--'), from, head, kind: 'message', lines, to });
    return true;
  }
}
