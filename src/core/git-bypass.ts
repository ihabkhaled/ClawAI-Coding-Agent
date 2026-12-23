import {
  GIT_BYPASS_MAX_DEPTH,
  GIT_BYPASS_TEXT,
  GIT_COMMIT_SHORT_BYPASS,
  GIT_RUN_HOOK_NAMES,
  GIT_SKIP_HOOK_NAMES,
  GIT_TEXT_ARGUMENTS,
} from './git-bypass.constants';

/**
 * Refuses a git call that asks to skip the repository's hooks.
 *
 * Nothing the model writes becomes a git flag, so such a request would have
 * been ignored. Ignoring it left the model believing it had worked; this says no.
 */
export function assertNoHookBypass(
  operation: string,
  args: Readonly<Record<string, unknown>>,
): void {
  for (const [name, value] of Object.entries(args)) {
    if (GIT_TEXT_ARGUMENTS.has(name) || !requestsBypass(operation, name, value, 0)) continue;
    throw new Error(
      `workspace.git ${operation}: refused, "${name.slice(0, 80)}" asks to skip the repository's hooks. ` +
        'ClawAI never bypasses a hook or a check: fix what it reports, then retry.',
    );
  }
}

function requestsBypass(operation: string, name: string, value: unknown, depth: number): boolean {
  if (value === undefined || value === null) return false;
  if (depth > GIT_BYPASS_MAX_DEPTH) return true;
  return namesBypass(name, value) || holdsBypass(operation, value, depth);
}

function namesBypass(name: string, value: unknown): boolean {
  const plain = name.toLowerCase().replaceAll(/[^a-z]/gu, '');
  if (GIT_SKIP_HOOK_NAMES.has(plain)) return !isOff(value);
  return GIT_RUN_HOOK_NAMES.has(plain) && isOff(value);
}

function isOff(value: unknown): boolean {
  if (typeof value === 'string') return /^(?:0|false|off|no)$/iu.test(value.trim());
  return value === false || value === 0;
}

function holdsBypass(operation: string, value: unknown, depth: number): boolean {
  if (typeof value === 'string') return isBypassText(operation, value);
  if (typeof value !== 'object' || value === null) return false;
  return Object.entries(value).some(([name, inner]) =>
    requestsBypass(operation, name, inner, depth + 1),
  );
}

function isBypassText(operation: string, text: string): boolean {
  if (operation === 'commit' && GIT_COMMIT_SHORT_BYPASS.test(text)) return true;
  return GIT_BYPASS_TEXT.some((pattern) => pattern.test(text));
}
