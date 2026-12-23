export interface ProjectMemoryWatchPorts {
  /** Whether the server already had this conversation, so its earlier content is unknown. */
  readonly existing: (threadId: string) => boolean;
  /** A clean run finished and its final answer suggested this text. */
  readonly suggest: (text: string, root: string) => void;
}
