import type { CodeMap } from '../core/code-map.types';
import type { CheckedFile, CheckedFileReader } from './checked-files.types';
import type { ModelHelper } from './feature-host.types';

export interface CodeMapPorts {
  readonly models: ModelHelper;
  readonly files: CheckedFileReader;
  /** Paths in the selected folder, not yet checked. */
  readonly listFiles: (signal: AbortSignal) => Promise<readonly string[]>;
  readonly language: string;
  readonly report: (message: string) => void;
}

export interface DrawnCodeMap {
  readonly map: CodeMap;
  /** Every file whose text was sent, in the order it was sent. */
  readonly sent: readonly CheckedFile[];
}
