import type { PrivateFileGuard } from '../core/private-files.types';
import type { PrivateAbove } from '../headless/headless-main.types';

/** What keeps a file out of the knowledge tool beyond the ignore files on disk: the user's `clawAI.exclude`. */
export interface KnowledgePrivacy {
  readonly exclude?: readonly string[] | undefined;
  readonly above?: PrivateAbove | undefined;
  /** The host's own guard (the editor's, with its shipped-default rules); when given it replaces the two above. */
  readonly guard?: (() => PrivateFileGuard) | undefined;
}
