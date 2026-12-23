import { toolsProfileProblem } from '../sdk/tools-profile';

import type { HeadlessInvocation } from './headless-args.types';

type ToolsFlags = Partial<
  Pick<HeadlessInvocation, 'toolsProfile' | 'deferTools' | 'pullRequests' | 'diagrams'>
>;

/**
 * `--tools-profile` and `--defer-tools`: the two ways to make the tool catalog
 * cheaper. Neither grants anything; a string is the first mistake found.
 * `--pull-requests` is the switch for `workspace.pr`; the grants come from `--allow-tools`.
 * `--diagrams` is the switch for `workspace.diagram`, under the same grants as files.
 */
export function toolsFlags(
  values: ReadonlyMap<string, readonly string[]>,
  flags: ReadonlySet<string>,
): ToolsFlags | string {
  const profile = values.get('toolsProfile')?.at(-1);
  const problem = profile === undefined ? undefined : toolsProfileProblem(profile);
  if (problem !== undefined) return `--tools-profile: ${problem}`;
  return {
    ...(profile === undefined ? {} : { toolsProfile: profile }),
    ...(flags.has('--defer-tools') ? { deferTools: true as const } : {}),
    ...(flags.has('--pull-requests') ? { pullRequests: true as const } : {}),
    ...(flags.has('--diagrams') ? { diagrams: true as const } : {}),
  };
}
