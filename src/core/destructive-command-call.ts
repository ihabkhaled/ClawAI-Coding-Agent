import { isDestructiveProgram, isDestructiveScript, sqlDestroys } from './destructive-command';
import {
  DESTRUCTIVE_CALL_MAX_DEPTH,
  DESTRUCTIVE_CALL_TOOLS,
} from './destructive-command-call.constants';

type Fields = Readonly<Record<string, unknown>>;

function isFields(value: unknown): value is Fields {
  return typeof value === 'object' && value !== null;
}

function strings(value: unknown): readonly string[] {
  return Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === 'string')
    : [];
}

function ownCommandDestroys(fields: Fields): boolean {
  const program = fields.executable ?? fields.executablePath;
  if (typeof program === 'string' && isDestructiveProgram(program, strings(fields.arguments))) {
    return true;
  }
  if (typeof fields.script === 'string' && isDestructiveScript(fields.script)) return true;
  // `data` is typed into a running program, usually a shell.
  if (typeof fields.data === 'string' && isDestructiveScript(fields.data)) return true;
  return typeof fields.statement === 'string' && sqlDestroys(fields.statement);
}

/** A command anywhere in the arguments, such as a development service's `command`. */
function holdsDestructiveCommand(value: unknown, depth: number): boolean {
  if (!isFields(value) || depth > DESTRUCTIVE_CALL_MAX_DEPTH) return false;
  return (
    ownCommandDestroys(value) ||
    Object.values(value).some((inner) => holdsDestructiveCommand(inner, depth + 1))
  );
}

/** A push that rewrites or deletes what is on the remote. */
function forcedPush(operation: string, args: Fields): boolean {
  if (operation !== 'push') return false;
  const { refspec, forceWithLease } = args;
  return forceWithLease !== undefined || (typeof refspec === 'string' && /^[+:]/u.test(refspec));
}

/**
 * Whether a tool call runs something that, as its text shows, deletes or raises rights.
 * Text detection only; see `destructive-command.ts`.
 */
export function isDestructiveCall(toolName: string, operation: string, args: Fields): boolean {
  if (toolName === 'workspace.git') return forcedPush(operation, args);
  return DESTRUCTIVE_CALL_TOOLS.has(toolName) && holdsDestructiveCommand(args, 0);
}
