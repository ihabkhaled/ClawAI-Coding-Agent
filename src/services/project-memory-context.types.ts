import type { RuntimeStudioInput } from './runtime-studio.types';

/** One Runtime V2 run as project memory sees it. */
export interface ProjectMemoryRun {
  /** The run's input, with its events also shown to the memory watcher. */
  readonly input: RuntimeStudioInput;
  /** Saved notes, and the request for a suggestion when this run may make one. */
  readonly preamble: () => string;
}

/** What the project-memory feature gives the two paths that start a run. */
export interface ProjectMemorySource {
  /** The saved notes of a folder as a bounded, labelled block; empty when there are none. */
  notes(root: string): string;
  /** Starts watching a run. */
  watch(input: RuntimeStudioInput, root: string): ProjectMemoryRun;
}
