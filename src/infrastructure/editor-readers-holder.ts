import type { EditorReaders } from '../core/editor-readers.types';

/** Where the feature that can read the editor meets the tool that asks for it. */
export class EditorReadersHolder {
  private readers: EditorReaders | undefined;

  attach(readers: EditorReaders): { dispose(): void } {
    this.readers = readers;
    return {
      dispose: () => {
        if (this.readers === readers) this.readers = undefined;
      },
    };
  }

  current(): EditorReaders | undefined {
    return this.readers;
  }
}
