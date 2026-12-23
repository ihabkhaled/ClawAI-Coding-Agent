export interface ModelTeamRunListener {
  started(): void;
  /** `task` is the start of what the user asked for, or empty when it is not known. */
  finished(task: string): void;
}
