import { z } from 'zod';

import { globMatches } from './glob-match';
import { coversOperation } from './policy-rule-match';
import { policyRuleSchema, type PolicyRule } from './policy-v2';
import { privateList } from './private-files';
import { createPrivateGuard } from './private-files-guard';
import { SHIPPED_SECRET_STORE_RULES } from './private-files.constants';
import { isSafeToolWorkspacePath } from './workspace-path-policy';

// Held on its own, so no `clawAI.exclude` setting can switch the shipped list off.
const secretStores = createPrivateGuard(
  { listsIn: () => [] },
  privateList('secret stores', '', SHIPPED_SECRET_STORE_RULES, 'ignore-file'),
);

export function isSecretStorePath(path: string): boolean {
  return secretStores.exclusionOf(path) !== undefined;
}

/** A file a search or glob may name: one `read` would open and no shipped list calls secret. */
export function isSearchablePath(path: string): boolean {
  return isSafeToolWorkspacePath(path) && !isSecretStorePath(path);
}

const organizationRulesSchema = z.object({ rules: z.array(policyRuleSchema).optional() }).loose();

/**
 * The files a written deny rule keeps out of search results. The rule cannot be
 * judged from the call, which names a folder, so it is judged file by file.
 */
export function searchExclusion(
  project: { readonly rules: readonly PolicyRule[] },
  organization: unknown,
): (path: string) => boolean {
  const parsed = organizationRulesSchema.safeParse(organization ?? {});
  if (!parsed.success) return () => true;
  const denied = [...project.rules, ...(parsed.data.rules ?? [])].flatMap((rule) =>
    rule.outcome === 'deny' &&
    rule.pathGlob !== undefined &&
    (rule.tool === undefined || rule.tool === 'workspace.files') &&
    (rule.operation === undefined ||
      coversOperation(rule, 'search') ||
      coversOperation(rule, 'glob'))
      ? [rule.pathGlob]
      : [],
  );
  return (path) => denied.some((glob) => globMatches(glob, path));
}
