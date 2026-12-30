import type { ToolInvocation } from './runtime/runtime-tool-contracts';

const WRITE_OPERATIONS: ReadonlySet<string> = new Set([
  'artifact',
  'copy',
  'create',
  'delete',
  'mkdir',
  'patch',
  'rename',
  'update',
]);
/** What a call may send at the top level as it is; anything else belongs inside an operation. */
const TOP_LEVEL_FIELDS: ReadonlySet<string> = new Set(['rootKey', 'path']);
const HUNK_FIELDS = [
  'before',
  'after',
  'beforeLines',
  'afterLines',
  'beforeBase64',
  'afterBase64',
] as const;

type Fields = Record<string, unknown>;

function isFields(value: unknown): value is Fields {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Hunk fields a patch put beside `hunks`: moved into it, or dropped when they only repeat it. */
function patchFields(operation: Fields): Fields {
  if (operation.kind !== 'patch') return operation;
  const stray = HUNK_FIELDS.filter((field) => operation[field] !== undefined);
  if (stray.length === 0) return operation;
  const rest = Object.fromEntries(
    Object.entries(operation).filter(([key]) => !(stray as readonly string[]).includes(key)),
  );
  const hunk = Object.fromEntries(stray.map((field) => [field, operation[field]]));
  const { hunks } = operation;
  if (hunks === undefined) return { ...rest, hunks: [hunk] };
  const only: unknown = Array.isArray(hunks) && hunks.length === 1 ? hunks[0] : undefined;
  const repeats =
    isFields(only) &&
    stray.every((field) => JSON.stringify(only[field]) === JSON.stringify(operation[field]));
  // Anything else says two things about the file, so it stays and is refused.
  return repeats ? rest : operation;
}

function rooted(value: Fields, soleRootKey: string | undefined): Fields {
  return soleRootKey === undefined || value.rootKey !== undefined
    ? value
    : { ...value, rootKey: soleRootKey };
}

/**
 * The arguments of a `workspace.files` call with the slips that have one meaning repaired, before
 * the call is validated, asked about or run: the operation's fields sent at the top level are
 * wrapped in a transaction, a missing `rootKey` is the only workspace folder, and a patch's lines
 * sent beside its hunks move into them. The strict schema still judges the result, and a write
 * still has to name the hash it read.
 */
export function workspaceFileArguments(
  invocation: Pick<ToolInvocation, 'arguments' | 'invocationId' | 'operation'>,
  soleRootKey: string | undefined,
): ToolInvocation['arguments'] {
  const { arguments: args, invocationId, operation } = invocation;
  const write = WRITE_OPERATIONS.has(operation);
  // A call that names only a folder and a path is already accepted as it is.
  const flat =
    write &&
    args.transaction === undefined &&
    typeof args.path === 'string' &&
    Object.keys(args).some((key) => !TOP_LEVEL_FIELDS.has(key));
  const transaction: unknown = flat
    ? {
        // Derived from the call, so a replayed invocation is the same invocation.
        transactionId: `flat-${invocationId}`.slice(0, 200),
        summary: `${operation} ${typeof args.path === 'string' ? args.path : ''}`.slice(0, 2_000),
        operations: [{ kind: operation, ...args }],
      }
    : args.transaction;
  if (!isFields(transaction) || !Array.isArray(transaction.operations)) {
    return rooted(args, soleRootKey) as ToolInvocation['arguments'];
  }
  const operations = transaction.operations.map((item: unknown) =>
    isFields(item) ? patchFields(rooted(item, soleRootKey)) : item,
  );
  const wrapped = { ...transaction, operations };
  return (
    flat ? { transaction: wrapped } : { ...args, transaction: wrapped }
  ) as ToolInvocation['arguments'];
}
