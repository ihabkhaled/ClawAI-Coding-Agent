import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { z } from 'zod';

import {
  fileCreationCatalog,
  FileCreationError,
  planFileCreation,
  prepareFileSource,
  prepareFileTitle,
} from '../core/file-creation';
import {
  FILE_CREATION_TOOL_DESCRIPTION,
  FILE_CREATION_TOOL_PROPERTIES,
} from '../core/file-creation-tool.constants';
import {
  FILE_CREATION_MAX_SOURCE_BYTES,
  FILE_CREATION_TOOL_NAME,
} from '../core/file-creation.constants';
import { containedPath } from '../core/workspace-containment';
import { isSafeRelativeWorkspacePath } from '../core/workspace-path-policy';

import { FILE_CREATION_TOOL_OPERATIONS } from './file-creation-tool.constants';
import { optInToolkit } from './opt-in-toolkit';
import { createWriteScope, pathCandidates, pathInScope, scopeRefusal } from './write-scope';

import type { FileCreationPort } from '../backend/file-creation-client.types';
import type { AgentToolkit } from './agent-sdk.types';
import type { AgentPermissions } from './workspace-toolkit.types';
import type { WriteScope } from './write-scope.types';

interface FileCreationToolkitInput {
  readonly workspace: string;
  readonly permissions: AgentPermissions;
  readonly port: FileCreationPort;
}

interface CreateContext {
  readonly workspace: string;
  readonly permissions: AgentPermissions;
  readonly scope: WriteScope | undefined;
  readonly port: FileCreationPort;
}

const createSchema = z
  .object({
    path: z.string().min(1),
    format: z.string().min(1).max(40).optional(),
    title: z.string().optional(),
    text: z.string().optional(),
    sourcePath: z.string().min(1).optional(),
  })
  .strict();

type CreateArguments = z.infer<typeof createSchema>;

function readSource(workspace: string, args: CreateArguments): string {
  if ((args.text === undefined) === (args.sourcePath === undefined)) {
    throw new FileCreationError('no-source');
  }
  if (args.sourcePath === undefined) return args.text ?? '';
  if (!isSafeRelativeWorkspacePath(args.sourcePath)) throw new FileCreationError('unsafe-path');
  const target = containedPath(workspace, args.sourcePath);
  if (statSync(target).size > FILE_CREATION_MAX_SOURCE_BYTES) {
    throw new FileCreationError('source-too-large');
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(target));
  } catch (error: unknown) {
    if (error instanceof TypeError) throw new FileCreationError('binary-source');
    throw error;
  }
}

function assertInScope(context: CreateContext, target: string): void {
  const { scope, workspace } = context;
  if (scope === undefined) return;
  if (pathCandidates(workspace, target).every((candidate) => pathInScope(scope, candidate))) return;
  throw new Error(scopeRefusal(`${FILE_CREATION_TOOL_NAME} create`, target, scope));
}

/** Exclusive on purpose: a file that appeared during the wait is kept, not replaced. */
function writeNewFile(workspace: string, relative: string, bytes: Uint8Array): void {
  mkdirSync(path.dirname(containedPath(workspace, relative)), { recursive: true });
  try {
    writeFileSync(containedPath(workspace, relative), bytes, { flag: 'wx' });
  } catch (error: unknown) {
    if (error instanceof Error && 'code' in error && error.code === 'EEXIST') {
      throw new FileCreationError('already-exists');
    }
    throw error;
  }
}

async function createFile(
  context: CreateContext,
  args: CreateArguments,
  signal: AbortSignal | undefined,
): Promise<Record<string, unknown>> {
  const { workspace, permissions, port } = context;
  if (!permissions.allow.includes('write'))
    throw new Error('Creating a file needs the write grant.');
  const plan = planFileCreation({
    path: args.path,
    format: args.format,
    protectedPaths: permissions.protectedPaths,
  });
  assertInScope(context, plan.path);
  if (existsSync(containedPath(workspace, plan.path))) {
    throw new FileCreationError('already-exists');
  }
  const source = prepareFileSource(readSource(workspace, args));
  const title = prepareFileTitle(args.title);
  const bytes = await port.create(
    { content: source.content, format: plan.format, ...(title === undefined ? {} : { title }) },
    signal,
  );
  signal?.throwIfAborted();
  assertInScope(context, plan.path);
  writeNewFile(workspace, plan.path, bytes);
  return {
    created: true,
    path: plan.path,
    format: plan.format,
    bytes: bytes.byteLength,
    redactedLines: source.redactedLines,
  };
}

/** Without the `write` grant only the list of formats is offered, except where refusals are answered. */
function operationsFor(permissions: AgentPermissions): typeof FILE_CREATION_TOOL_OPERATIONS {
  return permissions.allow.includes('write') || permissions.offerRefused === true
    ? FILE_CREATION_TOOL_OPERATIONS
    : { formats: 'read' };
}

/**
 * `workspace.create-file` for the command line and the SDK: Markdown text to a
 * PDF, Word, Excel, PowerPoint or other document in the workspace. It exists
 * only with its own switch (`fileCreation`), and keeps to the write scope and
 * the protected files like every other write.
 */
export function fileCreationToolkit(input: FileCreationToolkitInput): AgentToolkit {
  const { permissions, port } = input;
  const context: CreateContext = {
    workspace: path.resolve(input.workspace),
    permissions,
    port,
    scope: createWriteScope({ scope: permissions.writeScope, deny: permissions.writeDeny }),
  };
  return optInToolkit(
    {
      name: FILE_CREATION_TOOL_NAME,
      description: FILE_CREATION_TOOL_DESCRIPTION,
      operations: operationsFor(permissions),
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        properties: FILE_CREATION_TOOL_PROPERTIES,
        required: [],
      },
      runsUnasked: ['formats'],
      execute: async (operation, args, signal) => {
        if (operation === 'formats') return { formats: fileCreationCatalog() };
        try {
          return await createFile(context, createSchema.parse(args), signal);
        } catch (error: unknown) {
          if (!(error instanceof FileCreationError)) throw error;
          return { created: false, reason: error.problem, detail: error.message };
        }
      },
    },
    permissions,
  );
}
