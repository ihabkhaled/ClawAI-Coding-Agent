import type { EditorReaders } from '../core/editor-readers.types';

export interface AttachEditorPorts {
  readonly readers: Pick<EditorReaders, 'debugState' | 'openEditors' | 'problems' | 'selection'>;
  /** Puts text in the message box. It is never sent from here. */
  readonly insert: (block: string) => Promise<void>;
}

export interface AttachEditorChoice {
  readonly label: string;
  readonly attach: () => Promise<void>;
}
