import type { SpawnRequest } from './agent-team-tool.types';

/** A spawn after its agent file was applied: never more than the request held before. */
export interface AppliedAgentFile {
  readonly request: SpawnRequest;
  /** The only tools the child may use; undefined means neither the file nor a parent named any. */
  readonly tools: readonly string[] | undefined;
  /** The file's text, framed as repository guidance, for the child's prompt. */
  readonly instructions: string | undefined;
  /** Tools the file names that the child does not get. */
  readonly ignoredTools: readonly string[];
  /** The file names a model; it is reported, never used. */
  readonly modelIgnored: boolean;
}
