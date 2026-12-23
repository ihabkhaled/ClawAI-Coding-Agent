import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { parseHeadlessArgs } from '../../src/headless/headless-args';
import { agentToolkit } from '../../src/sdk/agent-toolkit';
import { fileCreationToolkit } from '../../src/sdk/file-creation-toolkit';
import { SAMPLE_FILES } from '../helpers/file-creation-samples';

import type { FileCreationPort } from '../../src/backend/file-creation-client.types';
import type { AgentPermissions } from '../../src/sdk/workspace-toolkit.types';

const NAME = 'workspace.create-file';
let workspace = '';
const port = { create: vi.fn<FileCreationPort['create']>() };

beforeEach(() => {
  workspace = mkdtempSync(path.join(tmpdir(), 'claw-create-'));
  port.create.mockReset().mockResolvedValue(SAMPLE_FILES.docx);
});
afterEach(() => {
  rmSync(workspace, { recursive: true, force: true });
});

function toolkit(change: Partial<AgentPermissions> = {}) {
  const permissions: AgentPermissions = { allow: ['read', 'write', 'http-write'], ...change };
  return fileCreationToolkit({ workspace, permissions, port });
}
const call = (args: Record<string, unknown>) => ({
  toolName: NAME,
  operation: 'create',
  arguments: args,
});

describe('workspace.create-file on the command line', () => {
  it('writes the finished file into a new folder', async () => {
    const result = await toolkit().execute(call({ path: 'out/report.docx', text: '# Hi' }));
    expect(result).toMatchObject({ created: true, path: 'out/report.docx', format: 'docx' });
    expect(readFileSync(path.join(workspace, 'out/report.docx'))).toEqual(SAMPLE_FILES.docx);
  });

  it('never overwrites, even a file that appeared during the wait', async () => {
    const target = path.join(workspace, 'a.docx');
    port.create.mockImplementationOnce(async () => {
      writeFileSync(target, 'mine');
      return SAMPLE_FILES.docx;
    });
    const late = await toolkit().execute(call({ path: 'a.docx', text: 'x' }));
    const early = await toolkit().execute(call({ path: 'a.docx', text: 'x' }));
    expect(late).toMatchObject({ created: false, reason: 'already-exists' });
    expect(early).toMatchObject({ created: false, reason: 'already-exists' });
    expect(port.create).toHaveBeenCalledOnce();
    expect(readFileSync(target, 'utf8')).toBe('mine');
  });

  it('keeps to the write scope and the protected files', async () => {
    const scoped = toolkit({ writeScope: ['docs/**'] });
    await expect(scoped.execute(call({ path: 'a.docx', text: 'x' }))).rejects.toThrow(
      'write scope',
    );
    const guarded = toolkit({ protectedPaths: ['legal/**'] });
    expect(await guarded.execute(call({ path: 'legal/a.docx', text: 'x' }))).toMatchObject({
      reason: 'protected-path',
    });
    expect(port.create).not.toHaveBeenCalled();
  });

  it('reads a source file, and refuses one that is not text or not there', async () => {
    writeFileSync(path.join(workspace, 'a.md'), '# Source');
    writeFileSync(path.join(workspace, 'a.bin'), Buffer.from([0xff, 0xfe, 0x00]));
    await toolkit().execute(call({ path: 'a.docx', sourcePath: 'a.md' }));
    expect(port.create.mock.calls[0]?.[0].content).toBe('# Source');
    expect(await toolkit().execute(call({ path: 'b.docx', sourcePath: 'a.bin' }))).toMatchObject({
      reason: 'binary-source',
    });
    await expect(
      toolkit().execute(call({ path: 'c.docx', sourcePath: 'gone.md' })),
    ).rejects.toThrow();
  });

  it('writes nothing after a cancel', async () => {
    const abort = new AbortController();
    port.create.mockImplementationOnce(async () => {
      abort.abort();
      return SAMPLE_FILES.docx;
    });
    await expect(
      toolkit().execute(call({ path: 'a.docx', text: 'x' }), abort.signal),
    ).rejects.toThrow();
    expect(existsSync(path.join(workspace, 'a.docx'))).toBe(false);
  });

  it('needs an approver and both grants to create', async () => {
    const request = call({ path: 'a.docx', text: 'x' });
    expect(await toolkit().authorize?.(request)).toBe(false);
    expect(await toolkit({ approve: () => true }).authorize?.(request)).toBe(true);
    const noWrite = toolkit({ allow: ['read', 'http-write'], approve: () => true });
    expect(await noWrite.authorize?.(request)).toBe(false);
    expect(noWrite.definitions).toMatchObject([{ operations: ['formats'] }]);
  });

  it('exists only when it is switched on', () => {
    const names = (fileCreation: boolean) =>
      JSON.stringify(
        agentToolkit({
          auth: { token: 't' },
          workspaceRoot: workspace,
          permissions: { allow: ['read', 'write', 'http-write'] },
          ...(fileCreation ? { fileCreation } : {}),
        }).definitions,
      );
    expect(names(false)).not.toContain(NAME);
    expect(names(true)).toContain(NAME);
  });
});

describe('--create-files', () => {
  const parse = (...extra: string[]) =>
    parseHeadlessArgs(['-p', 'task', ...extra], {}, process.cwd());

  it('is off by default and adds its grants when named', () => {
    const plain = parse('--permission-mode', 'ask');
    const on = parse('--permission-mode', 'ask', '--create-files');
    expect(plain.kind === 'run' && plain.invocation.fileCreation).toBeUndefined();
    expect(on.kind === 'run' && on.invocation.fileCreation).toBe(true);
    expect(on.kind === 'run' && on.invocation.allowTools).toEqual(
      expect.arrayContaining(['write', 'http-write']),
    );
  });

  it.each([
    [['--create-files'], '--permission-mode'],
    [
      ['--create-files', '--permission-mode', 'ask', '--allow-tools', 'read,write'],
      'write and http-write',
    ],
  ])('refuses %j', (extra, expected) => {
    expect(parse(...extra)).toMatchObject({
      kind: 'usage',
      message: expect.stringContaining(expected) as string,
    });
  });
});
