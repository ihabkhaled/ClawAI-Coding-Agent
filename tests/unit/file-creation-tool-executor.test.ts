import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ZeroRetentionRefusedError } from '../../src/backend/zero-retention-guard';
import { FileCreationError } from '../../src/core/file-creation';
import { classifiedOperation } from '../../src/core/runtime/runtime-operation-classification';
import { toolDefinitionSchema } from '../../src/core/runtime/runtime-tool-contracts';
import {
  FileCreationToolExecutor,
  fileCreationToolDefinition,
} from '../../src/infrastructure/file-creation-tool-executor';
import { SAMPLE_FILES } from '../helpers/file-creation-samples';

import type { FileCreationPort } from '../../src/backend/file-creation-client.types';
import type { ToolInvocation } from '../../src/core/runtime/runtime-tool-contracts';
import type { FileCreationWorkspace } from '../../src/infrastructure/file-creation-flow.types';

const server = { create: vi.fn<FileCreationPort['create']>() };
const workspace = {
  switchedOn: vi.fn(() => true),
  isTrusted: vi.fn(() => true),
  protectedPaths: () => ['legal/**'],
  exists: vi.fn(async () => false),
  readText: vi.fn(async () => '# From a file'),
  write: vi.fn<FileCreationWorkspace['write']>(async () => undefined),
};
const executor = new FileCreationToolExecutor({ server, workspace });

beforeEach(() => {
  vi.clearAllMocks();
  workspace.switchedOn.mockReturnValue(true);
  workspace.isTrusted.mockReturnValue(true);
  workspace.exists.mockResolvedValue(false);
  workspace.readText.mockResolvedValue('# From a file');
  workspace.write.mockResolvedValue(undefined);
  server.create.mockResolvedValue(SAMPLE_FILES.pdf);
});

function invocation(operation: string, args: object): ToolInvocation {
  return {
    schemaVersion: '2.0',
    invocationId: 'invocation:file',
    runId: 'runtime:file',
    turnId: 'turn:file',
    toolName: 'workspace.create-file',
    toolVersion: '1.0.0',
    operation,
    arguments: args as ToolInvocation['arguments'],
    targetId: 'target:workspace',
    epochs: { account: 1, workspace: 1, target: 1, policy: 1 },
    idempotencyKey: 'idempotency:file',
    requestedAt: '2026-12-23T00:00:00.000Z',
  };
}

const create = (args: object) =>
  executor.execute(invocation('create', { rootKey: 'workspace-1', path: 'docs/a.pdf', ...args }));

describe('workspace.create-file', () => {
  it('is a valid definition whose operations are both classified', () => {
    expect(toolDefinitionSchema.safeParse(fileCreationToolDefinition).success).toBe(true);
    expect(classifiedOperation('workspace.create-file', 'formats')).toMatchObject({
      effect: 'read',
    });
    expect(classifiedOperation('workspace.create-file', 'create')).toMatchObject({
      effect: 'network-write',
      risk: 'R3',
      reversible: false,
    });
  });

  it('lists the formats without a server call', async () => {
    const output = await executor.execute(invocation('formats', {}));
    expect(output.structured?.formats).toHaveLength(13);
    expect(server.create).not.toHaveBeenCalled();
  });

  it('sends scrubbed text and writes the finished file', async () => {
    const output = await create({ text: 'call with Bearer abc.def.ghi', title: 'Report' });

    const sent = server.create.mock.calls[0]?.[0];
    expect(sent).toMatchObject({ format: 'pdf', title: 'Report' });
    expect(sent?.content).not.toContain('abc.def.ghi');
    expect(workspace.write.mock.calls[0]?.[0]).toMatchObject({
      rootKey: 'workspace-1',
      path: 'docs/a.pdf',
      mimeType: 'application/pdf',
      bytes: SAMPLE_FILES.pdf,
    });
    expect(output.structured).toEqual({
      created: true,
      path: 'docs/a.pdf',
      format: 'pdf',
      bytes: SAMPLE_FILES.pdf.byteLength,
      redactedLines: 1,
    });
  });

  it('reads a workspace file as the source, never one outside it', async () => {
    await create({ sourcePath: 'notes/report.md' });
    expect(server.create.mock.calls[0]?.[0].content).toBe('# From a file');

    const output = await create({ sourcePath: '../secret.md' });
    expect(output.structured).toMatchObject({ created: false, reason: 'unsafe-path' });
    expect(workspace.readText).toHaveBeenCalledOnce();
  });

  it.each([
    ['both sources', { text: 'a', sourcePath: 'b.md' }, 'no-source'],
    ['no source', {}, 'no-source'],
    ['a protected file', { path: '.vscode/tasks.json', text: 'a' }, 'protected-path'],
    ['a place the user protected', { path: 'legal/a.pdf', text: 'a' }, 'protected-path'],
    ['a wrong name', { path: 'a.docx', format: 'pdf', text: 'a' }, 'format-mismatch'],
    ['an escape', { path: '../a.pdf', text: 'a' }, 'unsafe-path'],
  ])('refuses %s before anything is sent', async (_name, args, reason) => {
    const output = await create(args);
    expect(output.structured).toMatchObject({ created: false, reason });
    expect(server.create).not.toHaveBeenCalled();
    expect(workspace.write).not.toHaveBeenCalled();
  });

  it('sends nothing when it is off, untrusted, or the name is taken', async () => {
    workspace.switchedOn.mockReturnValueOnce(false);
    expect((await create({ text: 'a' })).structured).toMatchObject({ reason: 'switched-off' });
    workspace.isTrusted.mockReturnValueOnce(false);
    expect((await create({ text: 'a' })).structured).toMatchObject({ reason: 'untrusted' });
    workspace.exists.mockResolvedValueOnce(true);
    expect((await create({ text: 'a' })).structured).toMatchObject({ reason: 'already-exists' });
    expect(server.create).not.toHaveBeenCalled();
  });

  it('writes nothing when trust is withdrawn during the wait', async () => {
    server.create.mockImplementationOnce(async () => {
      workspace.isTrusted.mockReturnValue(false);
      return SAMPLE_FILES.pdf;
    });
    expect((await create({ text: 'a' })).structured).toMatchObject({ reason: 'untrusted' });
    expect(workspace.write).not.toHaveBeenCalled();
  });

  it('answers a server problem, and raises a retention refusal', async () => {
    server.create.mockRejectedValueOnce(new FileCreationError('busy'));
    expect((await create({ text: 'a' })).structured).toMatchObject({
      created: false,
      reason: 'busy',
    });
    server.create.mockRejectedValueOnce(new ZeroRetentionRefusedError('file-creation'));
    await expect(create({ text: 'a' })).rejects.toThrow('Zero data retention is on');
  });

  it('refuses an argument it does not know', async () => {
    await expect(create({ text: 'a', overwrite: true })).rejects.toThrow();
    expect(server.create).not.toHaveBeenCalled();
  });
});
