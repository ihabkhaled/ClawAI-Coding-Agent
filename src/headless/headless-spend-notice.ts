import type { HeadlessInvocation } from './headless-args.types';

/**
 * What a person at a terminal is told before a run that has no spend limit.
 *
 * By default one command can be several full runs (`--auto-continue` starts
 * more while the server budget keeps running out), and each uses the plan. The
 * ceiling is the number of runs, not dollars, because the CLI cannot know a
 * price before the server books it; `--max-spend` is the only dollar limit.
 * Undefined when a limit is set, or when nothing more than one run can start.
 */
export function spendNotice(invocation: HeadlessInvocation): string | undefined {
  if (invocation.maxSpendMicroUsd !== undefined || invocation.quiet === true) return undefined;
  const runs = (invocation.autoContinue ?? 0) + 1;
  if (runs < 2) return undefined;
  return `No spend limit is set: this command can start up to ${String(runs)} runs in a row, and each one uses your plan. Add --max-spend <dollars> to cap it, or --auto-continue 0 for one run.\n`;
}
