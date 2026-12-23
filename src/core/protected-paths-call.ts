import { z } from 'zod';

import { applyExactHunks } from './file-transaction';
import { normalizeTransactionEncoding } from './file-transaction-encoding';
import { isPackageManifest, isProtectedPath, pathSpellings } from './protected-paths';
import { protectedCommandTargets } from './protected-paths-command';
import { packageRunFieldsChanged } from './protected-paths-package';
import {
  GIT_OPERATIONS_WRITING_PATHS,
  IMPLIED_PROTECTED_PATHS,
  PROTECTED_PATH_MAX_REPORTED,
  PROTECTED_PATH_REPORTED_CHARS,
} from './protected-paths.constants';

import type {
  ProtectedCommand,
  ProtectedFileOperation,
  ProtectedPathCall,
  ProtectedPathPorts,
} from './protected-paths.types';

type Fields = Readonly<Record<string, unknown>>;

const MANIFEST_MOVES: readonly string[] = ['rename', 'copy'];
const MANIFEST_WRITES: readonly string[] = ['create', 'update', 'patch', 'artifact'];

const hunksSchema = z.array(z.object({ before: z.string().min(1), after: z.string() })).min(1);
const editsSchema = z
  .array(
    z.object({
      oldText: z.string().min(1),
      newText: z.string(),
      replaceAll: z.boolean().optional(),
    }),
  )
  .min(1);

function isFields(value: unknown): value is Fields {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value !== '' ? value : undefined;
}

function texts(value: unknown): readonly string[] {
  return Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === 'string')
    : [];
}

function present(values: readonly unknown[]): readonly string[] {
  return texts(values).filter((value) => value !== '');
}

function fileOperation(kind: string, fields: Fields): ProtectedFileOperation {
  return {
    kind,
    rootKey: text(fields.rootKey),
    path: text(fields.path),
    destinations: present([fields.destination, fields.to]),
    fields,
  };
}

/** Every file operation a call asks for: flat, in a transaction, as a list of paths or as an output. */
function fileOperations(call: ProtectedPathCall): readonly ProtectedFileOperation[] {
  const args = call.arguments;
  if (call.toolName === 'workspace.git' && !GIT_OPERATIONS_WRITING_PATHS.includes(call.operation)) {
    return [];
  }
  const nested =
    isFields(args.transaction) && Array.isArray(args.transaction.operations)
      ? args.transaction.operations.filter(isFields)
      : [];
  return [
    fileOperation(call.operation, args),
    ...(isFields(args.output) ? [fileOperation(call.operation, args.output)] : []),
    ...texts(args.paths).map((path) =>
      fileOperation(call.operation, { path, rootKey: args.rootKey }),
    ),
    ...nested.map((fields) => fileOperation(call.operation, fields)),
  ];
}

/** The command a call would run, or undefined when it runs none. */
function commandOf(args: Fields): ProtectedCommand | undefined {
  const shell = isFields(args.shell) ? args.shell.command : undefined;
  const programs = present([args.executable, args.executablePath]);
  // Two programs named: which one runs is the tool's business, so neither is trusted to be a read.
  const program = programs.length === 1 ? programs[0] : undefined;
  const words = [
    ...(program === undefined ? programs : []),
    ...texts(args.arguments),
    ...texts(args.command),
    ...present([args.command, shell, args.script, args.data, args.stdin]),
  ];
  if (program === undefined && words.length === 0) return undefined;
  return {
    program,
    words,
    cwd: text(args.cwd) ?? '.',
    rootKey: text(args.cwdRootKey) ?? text(args.rootKey),
  };
}

/** The fields with base64 and line-array content decoded, or undefined when they do not decode. */
function decodedFields(fields: Fields): Fields | undefined {
  try {
    const decoded = normalizeTransactionEncoding({ operations: [fields] });
    return isFields(decoded) && Array.isArray(decoded.operations)
      ? decoded.operations.find(isFields)
      : undefined;
  } catch {
    return undefined;
  }
}

function patchedContent(fields: Fields, before: string | undefined): string | undefined {
  const hunks = hunksSchema.safeParse(decodedFields(fields)?.hunks);
  if (before === undefined || !hunks.success) return undefined;
  try {
    return applyExactHunks(before, hunks.data);
  } catch {
    return undefined;
  }
}

/** The SDK's `oldText` to `newText` form. A pair that is not found leaves the text as it was. */
function replacedContent(fields: Fields, before: string | undefined): string | undefined {
  const edits = editsSchema.safeParse(fields.edits ?? [fields]);
  if (before === undefined || !edits.success) return undefined;
  const feed = (value: string): string => value.replaceAll('\r\n', '\n');
  return edits.data.reduce((source, edit) => {
    const [needle, next] = [feed(edit.oldText), feed(edit.newText)];
    return edit.replaceAll === true
      ? source.replaceAll(needle, () => next)
      : source.replace(needle, () => next);
  }, feed(before));
}

/** What the file would hold afterwards, or undefined when that cannot be worked out. */
function contentAfter(
  { kind, fields }: ProtectedFileOperation,
  before: string | undefined,
): string | undefined {
  if (kind === 'patch') return patchedContent(fields, before);
  const replaces = fields.oldText !== undefined || fields.edits !== undefined;
  const content = decodedFields(fields)?.content;
  // An update that carries both forms could be read either way, so it is not read at all.
  if (kind === 'update' && replaces) {
    return Object.keys(fields).some((key) => key.startsWith('content'))
      ? undefined
      : replacedContent(fields, before);
  }
  return typeof content === 'string' ? content : undefined;
}

/** Whether an operation on a package.json changes what it runs. Deleting one runs nothing. */
function changesManifest(operation: ProtectedFileOperation, ports: ProtectedPathPorts): boolean {
  const { kind, rootKey, path, destinations } = operation;
  const read = ports.readText;
  if (read === undefined || path === undefined) return false;
  const names = (target: string): boolean =>
    pathSpellings(target, rootKey, ports).some(isPackageManifest);
  if (MANIFEST_MOVES.includes(kind)) {
    return destinations.some(names) && packageRunFieldsChanged(undefined, read(rootKey, path));
  }
  if (!MANIFEST_WRITES.includes(kind) || !names(path)) return false;
  const before = read(rootKey, path);
  return packageRunFieldsChanged(before, contentAfter(operation, before));
}

function operationTargets(
  operation: ProtectedFileOperation,
  extra: readonly string[],
  ports: ProtectedPathPorts,
): readonly string[] {
  const { path, destinations, rootKey } = operation;
  const named = [...(path === undefined ? [] : [path]), ...destinations];
  const hits = named.filter((target) =>
    pathSpellings(target, rootKey, ports).some((spelling) => isProtectedPath(spelling, extra)),
  );
  if (hits.length > 0 || !changesManifest(operation, ports)) return hits;
  return named.slice(-1);
}

/**
 * The protected targets of one call that is not a plain read, as the person
 * should see them; empty when there are none. The caller decides what a read
 * is: this never looks at whether the operation writes.
 */
export function protectedCallTargets(
  call: ProtectedPathCall,
  extra: readonly string[] = [],
  ports: ProtectedPathPorts = {},
): readonly string[] {
  const implied = IMPLIED_PROTECTED_PATHS[`${call.toolName}.${call.operation}`];
  const command = commandOf(call.arguments);
  const found = [
    ...(implied === undefined ? [] : [implied]),
    ...fileOperations(call).flatMap((operation) => operationTargets(operation, extra, ports)),
    ...(command === undefined ? [] : protectedCommandTargets(command, extra, ports)),
  ];
  return [...new Set(found.map((target) => target.slice(0, PROTECTED_PATH_REPORTED_CHARS)))].slice(
    0,
    PROTECTED_PATH_MAX_REPORTED,
  );
}
