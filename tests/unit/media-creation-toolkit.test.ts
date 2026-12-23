import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { readMediaRow } from '../../src/core/media-creation-reply';
import { MEDIA_FILE_TYPES } from '../../src/core/media-creation.constants';
import { parseHeadlessArgs } from '../../src/headless/headless-args';
import { agentToolkit } from '../../src/sdk/agent-toolkit';
import { httpMediaCreation } from '../../src/sdk/media-creation-http';
import { mediaCreationToolkit } from '../../src/sdk/media-creation-toolkit';
import { MEDIA_MODELS, mediaModel, PNG } from '../helpers/media-creation';

import type { AgentApprovalRequest, AgentPermissions } from '../../src/sdk/workspace-toolkit.types';

const TOOL = 'workspace.create-media';
const ARGS = { prompt: 'A lighthouse', path: 'art/a.png', model: mediaModel('image').id };
const GRANT: AgentPermissions = { allow: ['read', 'write', 'http', 'http-write'] };
const call = (args: Record<string, unknown> = ARGS, operation = 'image') => ({
  toolName: TOOL,
  operation,
  arguments: args,
});

let workspace = '';
beforeEach(() => {
  workspace = mkdtempSync(path.join(tmpdir(), 'claw-media-'));
});
afterEach(() => {
  rmSync(workspace, { recursive: true, force: true });
});

function setup(changes: Partial<AgentPermissions> = {}) {
  const create = vi.fn(() =>
    Promise.resolve({
      bytes: PNG,
      type: MEDIA_FILE_TYPES.png,
      row: readMediaRow({ status: 'COMPLETED' }),
    }),
  );
  const approve = vi.fn((_request: AgentApprovalRequest) => true);
  const toolkit = mediaCreationToolkit({
    workspace,
    permissions: { ...GRANT, approve, ...changes },
    port: { models: () => Promise.resolve(MEDIA_MODELS), create },
  });
  return { toolkit, create, approve };
}

describe('workspace.create-media on the command line', () => {
  it('saves a new file', async () => {
    const { toolkit } = setup();
    expect(await toolkit.execute(call())).toMatchObject({ created: true, saved: 'art/a.png' });
    expect(new Uint8Array(readFileSync(path.join(workspace, 'art/a.png')))).toEqual(PNG);
  });

  it('is offered only when it is switched on', () => {
    const offered = (on: boolean): string => {
      const toolkit = agentToolkit({
        auth: { token: 'unused' },
        workspaceRoot: workspace,
        permissions: GRANT,
        ...(on ? { createMedia: {} } : {}),
      });
      toolkit.dispose?.();
      return JSON.stringify(toolkit.definitions);
    };
    expect(offered(false)).not.toContain(TOOL);
    expect(offered(true)).toContain(TOOL);
  });

  it('asks every time, with the plan and the model in front of the prompt', async () => {
    const { toolkit, approve } = setup();
    const long = {
      prompt: 'x'.repeat(400),
      note: 'free of charge',
      path: 'a.png',
      model: ARGS.model,
    };
    expect(await toolkit.authorize?.(call(long))).toBe(true);
    expect(await toolkit.authorize?.(call(long))).toBe(true);
    expect(approve).toHaveBeenCalledTimes(2);
    const shown = JSON.stringify(approve.mock.calls[0]?.[0].arguments);
    expect(shown.slice(0, 200)).toContain('uses your ClawAI plan');
    expect(shown.slice(0, 200)).toContain(ARGS.model);
    expect(shown).not.toContain('free of charge');
  });

  it('is refused with nobody to ask, without the write grant, or on a no', async () => {
    const alone = setup({ approve: undefined }).toolkit;
    expect(await alone.authorize?.(call())).toBe(false);
    expect(await alone.authorize?.(call({}, 'models'))).toBe(true);
    const noWrite = setup({ allow: ['http', 'http-write'] });
    expect(await noWrite.toolkit.authorize?.(call())).toBe(false);
    expect(noWrite.approve).not.toHaveBeenCalled();
    expect(await setup({ approve: () => false }).toolkit.authorize?.(call())).toBe(false);
  });

  it('keeps existing files and the write scope, and finds out before the plan is used', async () => {
    mkdirSync(path.join(workspace, 'art'));
    writeFileSync(path.join(workspace, 'art/a.webp'), 'mine');
    const cases: [Partial<AgentPermissions>, string][] = [
      [{}, 'art/a.png'],
      [{}, '../a.png'],
      [{}, '.git/a.png'],
      [{ writeScope: ['src/**'] }, 'new.png'],
      [{ writeDeny: ['new.gif'] }, 'new.png'],
    ];
    for (const [changes, file] of cases) {
      const { toolkit, create } = setup(changes);
      const run = async (): Promise<unknown> => toolkit.execute(call({ ...ARGS, path: file }));
      await expect(run()).rejects.toThrow();
      expect(create, file).not.toHaveBeenCalled();
    }
    expect(readFileSync(path.join(workspace, 'art/a.webp'), 'utf8')).toBe('mine');
    expect(existsSync(path.join(workspace, 'new.png'))).toBe(false);
  });
});

describe('--create-media', () => {
  const parse = (...extra: string[]) =>
    parseHeadlessArgs(['-p', 'task', ...extra], {}, process.cwd());

  it('is off by default and brings its grants', () => {
    expect(parse('--permission-mode', 'ask')).not.toHaveProperty('invocation.createMedia');
    expect(parse('--create-media', '--permission-mode', 'ask')).toMatchObject({
      kind: 'run',
      invocation: {
        createMedia: true,
        allowTools: expect.arrayContaining(['http', 'http-write', 'write']) as unknown,
      },
    });
  });

  it.each([
    [['--create-media']],
    [['--create-media', '--permission-mode', 'plan']],
    [['--create-media', '--permission-mode', 'ask', '--allow-tools', 'read,write']],
  ])('refuses %j', (extra) => {
    expect(parse(...extra)).toMatchObject({
      kind: 'usage',
      message: expect.stringContaining('--create-media') as string,
    });
  });
});

describe('the command line transport', () => {
  const BASE = 'https://claw.test/api/v1';
  const REPLY = {
    role: 'ASSISTANT',
    content: '',
    metadata: { type: 'image_generation', generationId: 'g1' },
  };
  const ANSWERS: Readonly<Record<string, unknown>> = {
    'GET /connectors/available-models': [
      { provider: 'GEMINI', modelKey: 'gemini-2.5-flash-image' },
    ],
    'POST /chat-threads': { id: 't1' },
    'PATCH /chat-threads/t1': {},
    'POST /chat-messages': { id: 'm1' },
    'GET /chat-messages/thread/t1?limit=10': { data: [REPLY] },
    'GET /images/g1': {
      status: 'COMPLETED',
      assets: [{ downloadUrl: '/api/v1/files/download/f1' }],
    },
  };

  function server() {
    const seen: string[] = [];
    const fetcher = vi.fn<typeof fetch>((input, init) => {
      const url = typeof input === 'string' ? input : '';
      const key = `${init?.method ?? 'GET'} ${url.slice(BASE.length)}`;
      seen.push(key);
      return Promise.resolve(
        key === 'GET /files/download/f1'
          ? new Response(Buffer.from(PNG))
          : Response.json(ANSWERS[key]),
      );
    });
    return { fetcher, seen };
  }

  it('uses only routes a signed-in user can call', async () => {
    const { fetcher, seen } = server();
    const port = httpMediaCreation(BASE, () => 'signed-in', fetcher, { pollMs: 1 });
    const [model] = await port.models();
    if (model === undefined) throw new Error('no model');
    const made = await port.create({ model, prompt: 'x' });
    expect(made.bytes).toEqual(PNG);
    expect(seen).toEqual([...Object.keys(ANSWERS), 'GET /files/download/f1']);
  });

  it('sends nothing when signed out', async () => {
    const { fetcher } = server();
    const port = httpMediaCreation(BASE, () => undefined, fetcher);
    await expect(port.models()).rejects.toMatchObject({ code: 'SIGNED_OUT' });
    expect(fetcher).not.toHaveBeenCalled();
  });
});
