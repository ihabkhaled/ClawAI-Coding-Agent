import { isHumanOnlyPath } from './auto-review-paths';
import {
  AUTO_REVIEW_COMMAND_EFFECTS,
  AUTO_REVIEW_OUTSIDE_PATTERN,
  AUTO_REVIEW_PROGRAMS,
  AUTO_REVIEW_READ_PROGRAMS,
  AUTO_REVIEW_RISKY_WORD_PATTERN,
  AUTO_REVIEW_UNSAFE_OPTION_PATTERN,
} from './auto-review.constants';
import { commandSpecSchema } from './command-spec';
import { classifyRemoteCommand } from './remote-command-policy';
import { REMOTE_SHELL_OPERATOR_PATTERN } from './remote-command-policy.constants';

import type { CommandSpec } from './command-spec';

/** An argument and every value packed inside it, as in `--out=../x` or `HEAD:.env`. */
function piecesOf(argument: string): string[] {
  return [argument, ...argument.split(/[=:,]/u)].filter((piece) => piece.length > 0);
}

function isOrdinaryArgument(argument: string): boolean {
  if (REMOTE_SHELL_OPERATOR_PATTERN.test(argument)) return false;
  if (AUTO_REVIEW_UNSAFE_OPTION_PATTERN.test(argument)) return false;
  if (AUTO_REVIEW_RISKY_WORD_PATTERN.test(argument)) return false;
  return piecesOf(argument).every(
    (piece) => !AUTO_REVIEW_OUTSIDE_PATTERN.test(piece) && !isHumanOnlyPath(piece),
  );
}

/** Anything that changes what the named program really runs, or outlives the call. */
function hasExtraReach(command: CommandSpec): boolean {
  return (
    command.shell !== undefined ||
    command.stdin !== undefined ||
    command.background === true ||
    command.elevation ||
    Object.keys(command.environment).length > 0 ||
    !AUTO_REVIEW_COMMAND_EFFECTS.has(command.expectedEffect)
  );
}

/** `npm.cmd` is `npm`; a path to a program is somebody's file, not a known program. */
function programName(executable: string): string {
  return executable.toLowerCase().replace(/\.(?:cmd|exe)$/u, '');
}

function isKnownStep(program: string, args: readonly string[]): boolean {
  if (AUTO_REVIEW_READ_PROGRAMS.has(program)) return classifyRemoteCommand(program, args) === 'R1';
  if (!Object.hasOwn(AUTO_REVIEW_PROGRAMS, program)) return false;
  const steps = AUTO_REVIEW_PROGRAMS[program];
  if (steps === null) return true;
  const [first] = args;
  return first !== undefined && steps?.includes(first) === true;
}

/**
 * True for a plain build, test, lint or read-only command inside the workspace.
 *
 * An allow-list, because a list of dangerous commands is never complete. It
 * cannot prove what a project's own script does; the reviewer, the command
 * sandbox and the rule that build files are the person's to change cover that.
 */
export function isReviewableCommand(
  candidate: Readonly<Record<string, unknown>>,
  targetId: string,
): boolean {
  const parsed = commandSpecSchema.safeParse({ ...candidate, targetId });
  if (!parsed.success || hasExtraReach(parsed.data)) return false;
  return (
    isKnownStep(programName(parsed.data.executable), parsed.data.arguments) &&
    parsed.data.arguments.every(isOrdinaryArgument)
  );
}
