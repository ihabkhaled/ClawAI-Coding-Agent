import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { webText } from '../../src/core/web-text';
import { createAgent } from '../../src/sdk/create-agent';

import type { HeadlessRunRequest } from '../../src/headless/headless-transport.types';
import type { RuntimeTransportPort } from '../../src/sdk/agent-sdk.types';
import type { AgentConfig } from '../../src/sdk/create-agent.types';

const LINKED = 'summarise https://youtu.be/abc';
const OFFERED = { clientIntent: true, outsideReading: true, readOnly: true };
const created: string[] = [];

afterEach(() => {
  for (const directory of created.splice(0)) rmSync(directory, { force: true, recursive: true });
});

interface Case {
  readonly offered?: Record<string, unknown> | undefined;
  readonly mode?: AgentConfig['permissionMode'];
  readonly typed?: string | null;
}

async function started({ offered = OFFERED, mode = 'plan', typed = LINKED }: Case) {
  const root = mkdtempSync(path.join(tmpdir(), 'claw-outside-reading-'));
  created.push(root);
  let request: (HeadlessRunRequest & Record<string, unknown>) | undefined;
  let markedAtStart = false;
  const read = vi.fn(async () => Promise.resolve({ startFields: offered }));
  const transport: RuntimeTransportPort = {
    signIn: async () => Promise.resolve('token'),
    createThread: async () => Promise.resolve('thread-outside'),
    accountRead: read,
    startRun: async (_token, sent) => {
      request = sent as HeadlessRunRequest & Record<string, unknown>;
      markedAtStart = webText.holds('thread-outside');
      return Promise.resolve({ runId: 'run-1', generation: 'gen-1' });
    },
    submitResult: async () => Promise.resolve({}),
    events: async function* stream() {
      yield await Promise.resolve({ type: 'run.completed' });
    },
  };
  webText.use(undefined);
  const agent = createAgent({
    workspaceRoot: root,
    auth: { token: 'token' },
    permissionMode: mode,
    transport,
  });
  await agent.run('the composed prompt', typed === null ? {} : { typedWords: typed });
  return { request, markedAtStart };
}

describe('a headless run asks the server to read a typed link', () => {
  it('sends the fields for a read-only run, after marking the conversation', async () => {
    const { request, markedAtStart } = await started({});

    expect(request).toMatchObject({ outsideReading: true, readOnly: true, clientIntent: LINKED });
    expect(markedAtStart).toBe(true);
    const definitions = request?.toolDefinitions as readonly { riskClasses: string[] }[];
    expect(definitions.length).toBeGreaterThan(0);
    expect(definitions.every((tool) => tool.riskClasses.join() === 'inspect')).toBe(true);
  });

  it.each<[string, Case]>([
    ['a run that may write', { mode: 'ask' }],
    ['no typed words', { typed: null }],
    ['words with no link', { typed: 'summarise the readme' }],
    ['a server that does not offer it', { offered: { clientIntent: true, readOnly: true } }],
    ['a server that offers it without the typed words', { offered: { outsideReading: true } }],
  ])('sends nothing for %s', async (_name, turn) => {
    const { request } = await started(turn);

    expect(request).not.toHaveProperty('outsideReading');
    expect(request).not.toHaveProperty('readOnly');
    expect(request).not.toHaveProperty('clientIntent');
  });
});
