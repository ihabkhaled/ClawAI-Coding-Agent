import { redactText } from '../core/redaction';
import { withoutHidden } from '../sdk/knowledge-sanitize';
import { PROJECT_MEMORY_MAX_TEXT_CHARS } from '../sdk/project-memory.constants';

import {
  PROJECT_NOTES_CLOSE,
  PROJECT_NOTES_LABEL,
  PROJECT_NOTES_MAX_CHARS,
  PROJECT_NOTES_OPEN,
} from './project-memory-context.constants';

import type { ProjectMemoryNote } from '../sdk/project-memory.types';
import type { ProjectMemoryRun, ProjectMemorySource } from './project-memory-context.types';
import type { RuntimeStudioInput } from './runtime-studio.types';

/** Anything that could open or close the block from inside a note. */
const BLOCK_TAG = /<(?=\s*\/?\s*project-notes)/giu;

let active: ProjectMemorySource | undefined;

/**
 * Makes the project-memory feature reachable from the paths that start a run.
 *
 * Process-wide, like the zero-retention posture: those paths are built before
 * any feature is registered, and with no source they behave as if there were
 * no notes.
 */
export function useProjectMemorySource(source: ProjectMemorySource): { dispose(): void } {
  // One owner: a second feature taking the slot would silently cut the first one off.
  if (active !== undefined && active !== source) {
    throw new Error('Two features claim the project-memory source.');
  }
  active = source;
  return {
    dispose: () => {
      if (active === source) active = undefined;
    },
  };
}

function noteLine(note: ProjectMemoryNote): string {
  const text = redactText(withoutHidden(note.text)).replace(/\s+/gu, ' ').replace(BLOCK_TAG, '(');
  return `- ${text.trim().slice(0, PROJECT_MEMORY_MAX_TEXT_CHARS)}`;
}

/** The notes as one labelled block. When they do not all fit, the newest stay. */
export function formatProjectNotes(notes: readonly ProjectMemoryNote[]): string {
  const kept: string[] = [];
  let used =
    PROJECT_NOTES_OPEN.length + PROJECT_NOTES_LABEL.length + PROJECT_NOTES_CLOSE.length + 3;
  for (const note of [...notes].reverse()) {
    const line = noteLine(note);
    if (used + line.length + 1 > PROJECT_NOTES_MAX_CHARS) break;
    kept.unshift(line);
    used += line.length + 1;
  }
  if (kept.length === 0) return '';
  return [PROJECT_NOTES_OPEN, PROJECT_NOTES_LABEL, ...kept, PROJECT_NOTES_CLOSE].join('\n');
}

/** The saved notes for a run in `root`; empty when the feature is not running. */
export function projectNotesFor(root: string): string {
  return active?.notes(root) ?? '';
}

/** A starting run with project memory attached, or unchanged when there is none to attach. */
export function projectMemoryRun(
  input: RuntimeStudioInput,
  root: () => string | undefined,
): ProjectMemoryRun {
  const folder = active === undefined ? undefined : root();
  if (active === undefined || folder === undefined) return { input, preamble: () => '' };
  return active.watch(input, folder);
}
