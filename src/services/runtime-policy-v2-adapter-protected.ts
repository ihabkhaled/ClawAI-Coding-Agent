import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { protectedCallTargets } from '../core/protected-paths-call';
import { landingPaths, readSmallText } from '../infrastructure/protected-path-landing';

import type { PolicyRequest } from '../core/policy-v2';
import type { ToolInvocation } from '../core/runtime/runtime-tool-contracts';

/** What the adapter's host tells the protected-path check. */
export interface RuntimeProtectedPathContext {
  /** The selected workspace folder, as a path or a `file:` URI. */
  readonly workspaceRoot: () => string;
  /**
   * The folder a root key stands for, so links resolve in every workspace
   * folder; undefined for one it does not know. Without it the selected folder is used.
   */
  readonly rootFolder?: ((rootKey: string) => string | undefined) | undefined;
  /** True for a workspace folder that is not the selected one. */
  readonly isOtherRoot?: ((rootKey: string) => boolean) | undefined;
  /** The user's own additions to the built-in list, from USER settings only. They can only add. */
  readonly protectedPaths?: (() => readonly string[]) | undefined;
}

/** A `file:` URI or an absolute path as a folder; undefined for a remote or virtual workspace. */
function folderOf(root: string): string | undefined {
  if (path.isAbsolute(root)) return root;
  try {
    return root.startsWith('file:') ? fileURLToPath(root) : undefined;
  } catch {
    return undefined;
  }
}

function rootOf(
  context: RuntimeProtectedPathContext,
  rootKey: string | undefined,
): string | undefined {
  if (rootKey === undefined || context.rootFolder === undefined) {
    return folderOf(context.workspaceRoot());
  }
  try {
    return context.rootFolder(rootKey);
  } catch {
    // An unknown root is refused by the tool; its path is still judged by its spelling.
    return undefined;
  }
}

/**
 * The protected files one tool call would write, or none for a read.
 *
 * Synchronous on purpose: the adapter asks again at the moment the call runs,
 * and an answer that has to be waited for could be stale by then.
 */
export function protectedTargetsOf(
  invocation: ToolInvocation,
  effect: PolicyRequest['effect'],
  context: RuntimeProtectedPathContext,
): readonly string[] {
  if (effect === 'read') return [];
  return protectedCallTargets(invocation, context.protectedPaths?.() ?? [], {
    landing: (rootKey, target) => {
      const root = rootOf(context, rootKey);
      return root === undefined ? [] : landingPaths(root, target);
    },
    readText: (rootKey, target) => {
      const root = rootOf(context, rootKey);
      return root === undefined ? undefined : readSmallText(root, target);
    },
  });
}

/** The request with its protected files first, so the card names them before anything else. */
export function protectedTargetsFirst(request: PolicyRequest): PolicyRequest {
  const subject = request.subject;
  const protectedPaths = subject?.protectedPaths ?? [];
  if (subject === undefined || protectedPaths.length === 0) return request;
  return {
    ...request,
    subject: { ...subject, paths: [...new Set([...protectedPaths, ...subject.paths])] },
  };
}
