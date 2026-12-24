import { folderPrivateGuard } from './private-files-workspace';

import type { PrivateFileGuard } from '../core/private-files.types';
import type { KnowledgePrivacy } from './knowledge-privacy.types';

/** The guard of one knowledge workspace: the host's own (the editor), else the globs and folder given. */
export function knowledgeGuard(workspace: string, privacy: KnowledgePrivacy): PrivateFileGuard {
  return privacy.guard?.() ?? folderPrivateGuard(workspace, privacy.exclude, privacy.above);
}
