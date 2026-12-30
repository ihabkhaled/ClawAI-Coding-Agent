/** The formats the server's export route accepts, named as a file extension. */
export type FileCreationFormat =
  | 'txt'
  | 'md'
  | 'pdf'
  | 'docx'
  | 'csv'
  | 'json'
  | 'html'
  | 'xlsx'
  | 'pptx'
  | 'zip'
  | 'epub'
  | 'odt'
  | 'rtf';

/** What the first bytes of a real file of one format look like. */
export type FileSignature =
  | { readonly kind: 'text' }
  | { readonly kind: 'prefix'; readonly text: string }
  /** A zip that must hold this entry; no entry means any zip. */
  | { readonly kind: 'zip'; readonly entry?: string }
  /** A zip whose first entry is an uncompressed `mimetype` naming this type. */
  | { readonly kind: 'typed-zip'; readonly mimeType: string };

/** What a file the server made must be before it is opened or saved. */
export interface ChatFileSpec {
  /** The name the server knows the format by. */
  readonly server: string;
  readonly mimeType: string;
  readonly signature: FileSignature;
}

export interface FileCreationSpec extends ChatFileSpec {
  /** Other names a person or a model writes for it. */
  readonly aliases: readonly string[];
  /** What the text turns into, for the model. */
  readonly holds: string;
}

export type FileCreationProblem =
  // Decided on this machine, before anything is sent.
  | 'switched-off'
  | 'untrusted'
  | 'unsafe-path'
  | 'protected-path'
  | 'unknown-format'
  | 'format-mismatch'
  | 'already-exists'
  | 'no-source'
  | 'binary-source'
  | 'empty-source'
  | 'source-too-large'
  | 'secret-in-source'
  // Answered by the server, or by what it sent back.
  | 'old-server'
  | 'busy'
  | 'refused'
  | 'failed'
  | 'timed-out'
  | 'expired'
  | 'bad-file'
  | 'file-too-large';

export interface FileCreationPlan {
  /** Workspace-relative, forward slashes, always ending in the format's extension. */
  readonly path: string;
  readonly name: string;
  /** Empty for the workspace folder itself. */
  readonly folder: string;
  readonly format: FileCreationFormat;
  readonly spec: FileCreationSpec;
}

export interface FileCreationSource {
  /** What may leave this machine: the text with its credentials masked. */
  readonly content: string;
  readonly bytes: number;
  readonly redactedLines: number;
}
