import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { env } from 'node:process';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { childConfig } from '../../src/sdk/agent-team-child';
import { agentToolkit } from '../../src/sdk/agent-toolkit';
import { carriesOutsideText, outsideTextMark } from '../../src/sdk/outside-text';

import type { AgentConfig } from '../../src/sdk/create-agent.types';
import type { AgentApprovalRequest } from '../../src/sdk/workspace-toolkit.types';

let root: string;

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'claw-outside-'));
});

afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

const search = { toolName: 'workspace.web', operation: 'search', arguments: { query: 'x' } };
const write = {
  toolName: 'workspace.file',
  operation: 'create',
  arguments: { path: 'a.txt', content: 'hello' },
};
const command = {
  toolName: 'workspace.command',
  operation: 'run',
  arguments: { executable: 'node', arguments: ['--version'] },
};
const read = { toolName: 'workspace.file', operation: 'list', arguments: { path: '.' } };

function config(extra: Partial<AgentConfig> = {}): AgentConfig {
  return {
    auth: { token: 't' },
    workspaceRoot: root,
    permissions: { allow: ['read', 'write', 'command'], allowedExecutables: ['node'] },
    research: 'SEARCH',
    webResearch: {
      run: () => Promise.resolve({ sources: [], evidence: 'page text' }),
    } as unknown as NonNullable<AgentConfig['webResearch']>,
    ...extra,
  };
}

async function toolkitAfterSearch(extra: Partial<AgentConfig> = {}) {
  const mark = outsideTextMark();
  const toolkit = agentToolkit(config({ outsideText: mark, ...extra }));
  expect(await toolkit.authorize?.(search)).toBe(true);
  await Promise.resolve(toolkit.execute(search)).catch(() => undefined);
  return { toolkit, mark };
}

const modes = [undefined, 'autonomous-scoped', 'strict', 'accept-edits', 'ask'] as const;

describe('changes after web text in the SDK', () => {
  it.each(modes)('refuses a write and a command with nobody to ask (%s)', async (mode) => {
    const { toolkit, mark } = await toolkitAfterSearch({ permissionMode: mode });
    expect(await toolkit.authorize?.(write)).toBe(false);
    expect(await toolkit.authorize?.(command)).toBe(false);
    expect(await toolkit.authorize?.(read)).toBe(true);
    expect(mark.holds()).toBe(true);
  });

  it.each(modes)('asks the approval callback once, and obeys it (%s)', async (mode) => {
    for (const answer of [true, false]) {
      const approve = vi.fn((_request: AgentApprovalRequest) => answer);
      const { toolkit } = await toolkitAfterSearch({
        permissionMode: mode,
        permissions: { allow: ['read', 'write', 'command'], approve },
      });
      approve.mockClear();
      expect(await toolkit.authorize?.(write)).toBe(answer);
      expect(approve).toHaveBeenCalledTimes(1);
    }
  });

  it('asks the command line person even when no permission mode was given', async () => {
    const confirmOutsideText = vi.fn(() => true);
    const { toolkit } = await toolkitAfterSearch({ confirmOutsideText });
    expect(await toolkit.authorize?.(write)).toBe(true);
    expect(confirmOutsideText).toHaveBeenCalledTimes(1);
  });

  it.each([undefined, 'autonomous-scoped'] as const)(
    'leaves a run that reads no web text as it was (%s)',
    async (mode) => {
      const approve = vi.fn(() => false);
      const confirmOutsideText = vi.fn(() => false);
      const toolkit = agentToolkit(config({ permissionMode: mode, confirmOutsideText }));
      expect(await toolkit.authorize?.(write)).toBe(true);
      await toolkit.execute(write);
      expect(await toolkit.authorize?.(command)).toBe(true);
      expect(await readFile(path.join(root, 'a.txt'), 'utf8')).toBe('hello');
      expect(confirmOutsideText).not.toHaveBeenCalled();
      expect(approve).not.toHaveBeenCalled();
      await rm(path.join(root, 'a.txt'));
    },
  );

  it('asks before a plan step runs the model own check command', async () => {
    const mark = outsideTextMark();
    mark.mark();
    const toolkit = agentToolkit(
      config({ outsideText: mark, taskPlan: true, permissionMode: 'autonomous-scoped' }),
    );
    const step = { id: 's', title: 'S', check: { executable: 'node', args: ['--version'] } };
    await toolkit.execute({
      toolName: 'task.plan',
      operation: 'set',
      arguments: { steps: [step] },
    });
    await expect(
      toolkit.execute({
        toolName: 'task.plan',
        operation: 'update',
        arguments: { id: 's', status: 'done' },
      }),
    ).rejects.toThrow(/not approved/u);
  });

  it('carries the mark from the store of an earlier run on the same thread', async () => {
    env.CLAW_STATE_DIR = root;
    const { webText } = await import('../../src/core/web-text');
    const { outsideTextConversation } = await import('../../src/sdk/outside-text-session');
    webText.use(undefined);
    const first = outsideTextConversation(config(), () => 'thread-1');
    first.config.outsideText?.mark();
    webText.use(undefined);
    // createAgent has no session yet while it asks, so the thread getter must not be called here.
    const next = outsideTextConversation(config({ threadId: 'thread-1' }), () => {
      throw new ReferenceError('the session is not there yet');
    });
    expect(next.config.outsideText?.holds()).toBe(true);
    delete env.CLAW_STATE_DIR;
  });

  it('ends a run that had a change refused as blocked, with the reason', async () => {
    env.CLAW_STATE_DIR = root;
    const { outsideTextConversation } = await import('../../src/sdk/outside-text-session');
    const conversation = outsideTextConversation(config(), () => undefined);
    const result = await conversation.judged(() => {
      conversation.config.outsideText?.refuse();
      return Promise.resolve({
        outcome: 'completed',
        exitCode: 0,
        toolCalls: 1,
        deniedCalls: 1,
        text: '',
      });
    });
    expect(result.outcome).toBe('blocked');
    expect(result.exitCode).not.toBe(0);
    expect(result.error).toContain('text from the web');
    delete env.CLAW_STATE_DIR;
  });
});

describe('which calls bring text in', () => {
  const call = (toolName: string, operation: string, args: Record<string, unknown> = {}) => ({
    toolName,
    operation,
    arguments: args,
  });
  it.each([
    [call('workspace.web', 'fetch'), undefined, true],
    [call('runtime.mcp', 'call'), undefined, true],
    [call('runtime.mcp', 'servers'), undefined, false],
    [call('workspace.pr', 'view'), undefined, true],
    [call('ssh.read', 'service-logs'), undefined, true],
    [call('browser.page', 'open', { url: 'http://localhost:3000' }), undefined, false],
    [call('browser.page', 'open', { url: 'https://example.com' }), undefined, true],
    [call('browser.page', 'open', { url: 'http://127.0.0.1' }), { url: 'https://a.example' }, true],
    [call('browser.page', 'snapshot'), { url: 'http://[::1]:8080/' }, false],
    [call('http.request', 'request', { url: 'http://app.localhost/' }), {}, false],
    [
      call('http.request', 'request', { url: 'http://localhost/' }),
      { finalUrl: 'https://x.example' },
      true,
    ],
    [call('workspace.browser', 'snapshot'), { evidence: [{ url: 'https://x.example' }] }, true],
    [call('workspace.file', 'read'), { url: 'https://x.example' }, false],
  ])('%o %o', (made, result, expected) => {
    expect(carriesOutsideText(made, result)).toBe(expected);
  });
});

describe('a sub-agent', () => {
  it('is given the mark and the person its parent has', () => {
    const outsideText = outsideTextMark();
    const confirmOutsideText = vi.fn(() => true);
    const child = childConfig({
      parent: config({ outsideText, confirmOutsideText }),
      link: {} as never,
      grant: { granted: ['read', 'write'], httpAllowHosts: [], shell: false } as never,
      request: { task: 't' } as never,
      root,
      token: 't',
    });
    expect(child.outsideText).toBe(outsideText);
    expect(child.confirmOutsideText).toBe(confirmOutsideText);
  });
});
