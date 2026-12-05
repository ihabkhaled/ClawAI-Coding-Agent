import type { SubAgentTask } from './multi-agent-dag';

/** A sub-agent a project defines in `.clawai/agents/<name>.md`. */
export interface FileAgentDefinition {
  readonly name: string;
  readonly description: string;
  /** Absent means "no narrowing", never "every tool". */
  readonly tools?: readonly string[];
  /** `PROVIDER/model`, honoured only when the delegating task already allows it. */
  readonly model?: string;
  readonly instructions: string;
}

export type FileAgentProblemCode =
  'too-large' | 'unreadable' | 'not-a-file' | 'header' | 'name' | 'field' | 'instructions';

export interface FileAgentProblem {
  /** The file name without `.md`, which is the name a task would use. */
  readonly name: string;
  readonly code: FileAgentProblemCode;
}

export type FileAgentParseResult =
  | { readonly ok: true; readonly agent: FileAgentDefinition }
  | { readonly ok: false; readonly problem: FileAgentProblem };

/** One entry of the agents folder, as the reader found it. */
export type FileAgentSourceFile =
  | { readonly fileName: string; readonly content: string }
  | { readonly fileName: string; readonly problem: 'too-large' | 'unreadable' | 'not-a-file' };

export interface FileAgentListing {
  /** True when the folder could not be listed completely and safely. */
  readonly unreadable: boolean;
  readonly files: readonly FileAgentSourceFile[];
}

export interface FileAgentSourcePort {
  list(): Promise<FileAgentListing>;
}

export interface FileAgentCatalog {
  readonly unreadable: boolean;
  readonly agents: readonly FileAgentDefinition[];
  readonly problems: readonly FileAgentProblem[];
}

export type FileAgentResolution =
  | { readonly kind: 'agent'; readonly agent: FileAgentDefinition }
  /** A file was meant and cannot be honoured: the task must not run without it. */
  | { readonly kind: 'refused' }
  | { readonly kind: 'absent' };

export interface FileAgentApplication {
  readonly task: SubAgentTask;
  /** Tools the file named that the task never had. */
  readonly ignoredTools: readonly string[];
  readonly modelIgnored: boolean;
}
