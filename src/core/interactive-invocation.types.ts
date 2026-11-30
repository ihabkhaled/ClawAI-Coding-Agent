/** Which of the process's streams are a terminal. */
export interface InvocationStreams {
  readonly stdinTty: boolean;
  readonly stderrTty: boolean;
}
