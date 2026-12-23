import { compactionSeed } from '../core/context-compaction';

import { SUGGESTED_NOTE_MARKER } from './project-memory-context.constants';
import {
  ANSWER_TAIL_CHARS,
  LOCAL_TOOL_OPERATIONS,
  OUTSIDE_PROMPT_PATTERN,
  OWN_PROMPT_MAX_CHARS,
} from './project-memory-run-watch.constants';

import type { RuntimeEvent } from '../core/runtime/runtime-protocol.schemas';
import type { ProjectMemoryWatchPorts } from './project-memory-run-watch.types';
import type { RuntimeStudioInput } from './runtime-studio.types';

/** The note an answer suggests on its last line, or nothing. */
export function suggestedNote(answer: string): string | undefined {
  const line = (answer.trimEnd().split('\n').at(-1) ?? '').replace(/^[*_>\s]+/u, '');
  if (!line.toLowerCase().startsWith(SUGGESTED_NOTE_MARKER.toLowerCase())) return undefined;
  const text = line
    .slice(SUGGESTED_NOTE_MARKER.length)
    .replace(/^[*_\s]+/u, '')
    .trim();
  return text.length === 0 ? undefined : text;
}

/** How the first message of a compacted conversation opens. */
const [CONTINUED_OPENING = ''] = compactionSeed('').split('\n');

function isLocalCall(toolName: unknown, operation: unknown): boolean {
  if (typeof toolName !== 'string' || typeof operation !== 'string') return false;
  if (!Object.hasOwn(LOCAL_TOOL_OPERATIONS, toolName)) return false;
  const allowed = LOCAL_TOOL_OPERATIONS[toolName];
  return allowed === 'every' || allowed?.includes(operation) === true;
}

/** False for a call to anything but a local tool, and for a call nobody saw requested. */
function isLocalToolEvent(event: RuntimeEvent, requested: Set<unknown>): boolean {
  if (!event.type.startsWith('tool.')) return true;
  const { invocationId, operation, toolName } = event.payload;
  if (event.type !== 'tool.requested') return requested.has(invocationId);
  requested.add(invocationId);
  return isLocalCall(toolName, operation);
}

/** The end of the answer so far; a new turn or tool call starts it again. */
function answerAfter(event: RuntimeEvent, answer: string): string {
  if (['run.created', 'model.turn.started', 'tool.requested'].includes(event.type)) return '';
  const { text } = event.payload;
  if (event.type !== 'model.delta' || typeof text !== 'string') return answer;
  return (answer + text).slice(-ANSWER_TAIL_CHARS);
}

/** A compacted conversation starts from a summary of one that may have read anything. */
function isOwnPrompt(input: RuntimeStudioInput): boolean {
  return (
    (input.fileIds ?? []).length === 0 &&
    input.prompt.length <= OWN_PROMPT_MAX_CHARS &&
    !input.prompt.startsWith(CONTINUED_OPENING) &&
    !OUTSIDE_PROMPT_PATTERN.test(input.prompt)
  );
}

/**
 * Decides which runs may suggest a note (memory poisoning).
 *
 * Trust belongs to the conversation, not to one run: a web page read three
 * messages ago is still in front of the model. A conversation is clean only
 * when every run in it was watched from its first event and called nothing but
 * local tools. Anything unknown counts as not clean.
 */
export class ProjectMemoryRunWatch {
  private readonly clean = new Map<string, boolean>();
  private readonly watched = new Set<string>();
  private generating: readonly string[] = [];

  constructor(private readonly ports: ProjectMemoryWatchPorts) {}

  /** Whether the conversation holds nothing but the user's words and local work so far. */
  isClean(threadId: string): boolean {
    return this.clean.get(threadId) === true;
  }

  /** Registers a run and returns the listener for its events. */
  begin(input: RuntimeStudioInput, root: string): (event: RuntimeEvent) => void {
    const { threadId } = input;
    this.watched.add(input.requestId);
    const before = this.clean.get(threadId) ?? !this.ports.existing(threadId);
    this.clean.set(threadId, before && isOwnPrompt(input));
    const requested = new Set<unknown>();
    let started = false;
    let answer = '';
    return (event) => {
      if (event.type === 'run.created') started = true;
      // A resumed run is joined midway: what it did before is unknown.
      if (!started || !isLocalToolEvent(event, requested)) this.clean.set(threadId, false);
      answer = answerAfter(event, answer);
      if (event.type !== 'run.completed' || !this.isClean(threadId)) return;
      const note = suggestedNote(answer);
      answer = '';
      if (note !== undefined) this.ports.suggest(note, root);
    };
  }

  /**
   * Follows every request the extension is generating. One that finished
   * without being watched (a research question, a comparison, a chat answer)
   * may have put outside content into any conversation, so none stays clean.
   */
  generations(active: readonly string[]): void {
    const settled = this.generating.filter((id) => !active.includes(id));
    this.generating = active;
    for (const id of settled) {
      if (this.watched.delete(id)) continue;
      for (const threadId of this.clean.keys()) this.clean.set(threadId, false);
    }
  }
}
