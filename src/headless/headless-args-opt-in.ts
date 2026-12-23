import type { AgentPermissionMode } from '../sdk/permission-modes.types';
import type { AgentToolCategory } from '../sdk/workspace-toolkit.types';
import type { HeadlessInvocation } from './headless-args.types';

/** What `--ssh-read`, `--contract-checks`, `--create-files` and `--create-media` add to an invocation. */
export type OptInFlags = Partial<
  Pick<HeadlessInvocation, 'sshRead' | 'contractChecks' | 'fileCreation' | 'createMedia'>
> & {
  readonly allowTools: readonly AgentToolCategory[];
};

interface Given {
  readonly values: ReadonlyMap<string, readonly string[]>;
  readonly flags: ReadonlySet<string>;
  readonly mode: AgentPermissionMode | undefined;
}

/** Why a flag and its category do not agree, or undefined when they do. */
function pairProblem(
  given: Given,
  tools: readonly AgentToolCategory[],
  flag: string,
  category: AgentToolCategory,
): string | undefined {
  const on = given.flags.has(flag);
  const named = tools.includes(category);
  if (named && !on)
    return `--allow-tools ${category} also needs ${flag}: the tool is off without it.`;
  return on && !named && given.values.has('allowTools')
    ? `${flag} also needs ${category} in --allow-tools.`
    : undefined;
}

/**
 * `--create-files` uses the ordinary `write` and `http-write` grants, which other
 * tools share, so naming one without the flag is no mistake; the flag without
 * them, or with nobody to approve a file, is.
 */
function fileCreationProblem(
  given: Given,
  tools: readonly AgentToolCategory[],
): string | undefined {
  if (!given.flags.has('--create-files')) return undefined;
  if (given.mode === undefined) {
    return '--create-files needs --permission-mode: every file is put to an approval, and without a mode nothing could approve it.';
  }
  const granted = tools.includes('write') && tools.includes('http-write');
  return given.values.has('allowTools') && !granted
    ? '--create-files also needs write and http-write in --allow-tools.'
    : undefined;
}

/** What the two network checks need besides their own category. */
function prerequisiteProblem({ values, flags, mode }: Given): string | undefined {
  if (flags.has('--ssh-read') && mode === undefined) {
    return '--ssh-read needs --permission-mode: every connection is put to an approval, and without a mode nothing could approve it.';
  }
  return flags.has('--contract-checks') && !values.has('httpAllowHost')
    ? '--contract-checks needs --http-allow-host: it checks only an API on a host you listed.'
    : undefined;
}

const MEDIA_CATEGORIES: readonly AgentToolCategory[] = ['http', 'http-write', 'write'];

/** `--create-media` uses grants other tools share too, so only the flag switches it on. */
function mediaProblem(
  { flags, mode, values }: Given,
  tools: readonly AgentToolCategory[],
): string | undefined {
  if (!flags.has('--create-media')) return undefined;
  if (mode === undefined || mode === 'plan') {
    return '--create-media needs --permission-mode, and not plan: every file uses your plan and is put to an approval.';
  }
  return values.has('allowTools') && MEDIA_CATEGORIES.some((category) => !tools.includes(category))
    ? `--create-media also needs ${MEDIA_CATEGORIES.join(',')} in --allow-tools.`
    : undefined;
}

function addedCategories(flags: Given['flags']): readonly AgentToolCategory[] {
  return [
    ...(flags.has('--ssh-read') ? (['ssh'] as const) : []),
    ...(flags.has('--contract-checks') ? (['contract'] as const) : []),
    ...(flags.has('--create-files') ? (['write', 'http-write'] as const) : []),
    ...(flags.has('--create-media') ? MEDIA_CATEGORIES : []),
  ];
}

/**
 * `--ssh-read` and `--contract-checks`: each is a switch of its own over a
 * category of its own. With no `--allow-tools` list, naming the switch is the
 * request for the category; with one, both must agree. A run that could never
 * use the tool (nobody to approve a connection, no host to check) is a mistake
 * named here instead of a refusal the model meets later.
 */
export function checkedOptIn(
  given: Given,
  tools: readonly AgentToolCategory[],
): OptInFlags | string {
  const { flags } = given;
  const problem =
    pairProblem(given, tools, '--ssh-read', 'ssh') ??
    pairProblem(given, tools, '--contract-checks', 'contract') ??
    fileCreationProblem(given, tools) ??
    mediaProblem(given, tools) ??
    prerequisiteProblem(given);
  if (problem !== undefined) return problem;
  return {
    allowTools: [...new Set([...tools, ...addedCategories(flags)])],
    ...(flags.has('--ssh-read') ? { sshRead: true as const } : {}),
    ...(flags.has('--contract-checks') ? { contractChecks: true as const } : {}),
    ...(flags.has('--create-files') ? { fileCreation: true as const } : {}),
    ...(flags.has('--create-media') ? { createMedia: true as const } : {}),
  };
}
