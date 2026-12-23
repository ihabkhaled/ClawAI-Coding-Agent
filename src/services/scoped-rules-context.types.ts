import type { ScopedRulesRun } from '../sdk/scoped-rules-run';
import type { RuntimeToolExecutorPort } from './runtime-tool-dispatcher';

/** The rules of a folder at the moment a run starts. */
export interface ScopedRulesStart {
  readonly rules: ScopedRulesRun;
  /** The files the user has in front of them, relative to the folder. */
  readonly openFiles: readonly string[];
}

/** What the scoped-rules feature gives the paths that start a run. */
export interface ScopedRulesSource {
  /** Nothing when the rules are switched off or the folder is not trusted. */
  start(root: string): ScopedRulesStart | undefined;
}

/** One Runtime V2 run as scoped rules see it. */
export interface ScopedRulesRuntime {
  /** Rules for the request and the open files. Each call starts afresh, as each attempt does. */
  readonly preamble: () => string;
  /** The executor, with rules added to the result of a call that touches a new file. */
  readonly executor: (inner: RuntimeToolExecutorPort) => RuntimeToolExecutorPort;
}
