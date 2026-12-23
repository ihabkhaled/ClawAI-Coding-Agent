/** What a drawing is made from: one file's text, or a folder's files with their import lines. */
export interface DiagramSubject {
  /** Workspace-relative. */
  readonly path: string;
  readonly kind: 'file' | 'folder';
  readonly files: readonly { readonly path: string; readonly text: string }[];
}
