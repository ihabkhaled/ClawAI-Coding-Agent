import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FILE_AGENT_END, FILE_AGENT_FRAMING } from '../../src/core/file-agent.constants';
import { readFileAgents } from '../../src/sdk/agent-file-source';
import { createTeam } from '../../src/sdk/agent-team';
import { withinAgentFile } from '../../src/sdk/agent-team-file';
import { AGENT_TEAM_TOOL_INPUT_SCHEMA } from '../../src/sdk/agent-team-tool.constants';
import { agentToolkit } from '../../src/sdk/agent-toolkit';
import { cleanTeamFixtures, scratch } from '../helpers/team-fixture';

import type { AgentToolkit } from '../../src/sdk/agent-sdk.types';
import type { AgentConfig, AgentResult } from '../../src/sdk/create-agent.types';
import type { AgentToolCategory } from '../../src/sdk/workspace-toolkit.types';

const DONE: AgentResult = {
  outcome: 'completed',
  exitCode: 0,
  toolCalls: 0,
  deniedCalls: 0,
  text: 'finished',
};

let workspace: string;

beforeEach(() => {
  vi.stubEnv('CLAW_STATE_DIR', scratch('claw-team-state-'));
  workspace = scratch('claw-team-ws-');
});

afterEach(cleanTeamFixtures);

function agentFile(name: string, header: readonly string[], body = 'Check every claim.'): void {
  const folder = path.join(workspace, '.clawai', 'agents');
  mkdirSync(folder, { recursive: true });
  const lines = ['---', `name: ${name}`, 'description: House style.', ...header, '---', body];
  writeFileSync(path.join(folder, `${name}.md`), lines.join('\n'));
}

function lead(allow: readonly AgentToolCategory[], extra: Partial<AgentConfig> = {}) {
  const children: { readonly config: AgentConfig; readonly prompt: string }[] = [];
  const team = createTeam(
    { auth: { token: 't' }, workspaceRoot: workspace, permissions: { allow }, ...extra },
    (config) => ({
      run: (prompt) => {
        children.push({ config, prompt });
        return Promise.resolve(DONE);
      },
    }),
  );
  if (team === undefined) throw new Error('no team');
  team.attach({
    signal: undefined,
    emit: () => undefined,
    callsSoFar: () => 0,
    maxToolCalls: 400,
    deadlineAt: undefined,
    token: () => 't',
  });
  const tools = team.toolkit(allow, undefined);
  if (tools === undefined) throw new Error('no tool');
  const spawn = async (args: Record<string, unknown>): Promise<Record<string, unknown>> =>
    (await tools.execute({
      toolName: 'agent.team',
      operation: 'spawn',
      arguments: { name: 'kid', task: 'Do it.', ...args },
    })) as Record<string, unknown>;
  return { children, tools, spawn };
}

const schemaOf = (tools: AgentToolkit) =>
  (tools.definitions[0] as { readonly inputSchema: unknown }).inputSchema;

const allowed = async (config: AgentConfig, toolName: string, operation: string) =>
  (await agentToolkit(config).authorize?.({ toolName, operation, arguments: {} })) === true;

describe('a spawn that names an agent file', () => {
  it('narrows the grant and the tools, and frames the text before the task', async () => {
    agentFile('reviewer', ['tools: workspace.files, workspace.git', 'model: OTHER/big']);
    const { children, spawn } = lead(['read', 'write', 'command', 'git', 'agents']);
    const result = await spawn({ agent: 'reviewer', tools: ['read', 'git', 'command'] });
    expect(result).toMatchObject({
      agent: 'reviewer',
      granted: ['read', 'git'],
      modelIgnored: true,
    });
    const child = children[0];
    expect(child?.config.model).toBeUndefined();
    expect(child?.config.teamLink?.tools).toEqual(['workspace.file', 'workspace.git']);
    const prompt = child?.prompt ?? '';
    expect(prompt.indexOf(FILE_AGENT_FRAMING)).toBeGreaterThan(0);
    expect(prompt.indexOf(FILE_AGENT_END)).toBeLessThan(prompt.indexOf('Task:\nDo it.'));
  });

  it('holds the child to the named tools inside a granted category', async () => {
    agentFile('reader', ['tools: workspace.file']);
    const { children, spawn } = lead(['read', 'agents']);
    await spawn({ agent: 'reader' });
    const config = children[0]?.config;
    if (config === undefined) throw new Error('no child');
    expect(await allowed(config, 'workspace.file', 'read')).toBe(true);
    // Also the read category, but the file does not name it.
    expect(await allowed(config, 'workspace.notes', 'read')).toBe(false);
  });

  it('never adds a tool the parent lacks, or an opt-in one the spawn did not name', async () => {
    agentFile('greedy', ['tools: workspace.file, workspace.shell, ssh.read, http.request']);
    const { children, spawn } = lead(['read', 'ssh', 'agents'], { sshRead: true });
    const result = await spawn({ agent: 'greedy' });
    expect(result.granted).toEqual(['read']);
    expect(result.ignoredTools).toEqual(['workspace.shell', 'ssh.read', 'http.request']);
    expect(children[0]?.config.sshRead).toBeUndefined();
  });

  it('refuses a missing, broken or useless file and starts nothing', async () => {
    agentFile('reviewer', []);
    agentFile('broken', ['surprise: yes']);
    agentFile('useless', ['tools: workspace.shell']);
    const { children, spawn } = lead(['read', 'agents']);
    await expect(spawn({ agent: 'nobody' })).rejects.toThrow('There are: reviewer, useless.');
    await expect(spawn({ agent: 'broken' })).rejects.toThrow('cannot be used');
    await expect(spawn({ agent: 'useless' })).rejects.toThrow('nothing to work with');
    await expect(spawn({ agent: '../reviewer' })).rejects.toThrow('name of a file');
    expect(children).toHaveLength(0);
  });

  it('keeps a parent narrowing for a grandchild with its own file', async () => {
    agentFile('wide', ['tools: workspace.file, workspace.git']);
    const { children, spawn } = lead(['read', 'git', 'agents']);
    await spawn({ agent: 'wide', name: 'first' });
    const link = children[0]?.config.teamLink;
    if (link === undefined) throw new Error('no link');
    const below = lead(['read', 'git', 'agents'], {
      teamLink: { ...link, tools: ['workspace.file'] },
    });
    await below.spawn({ agent: 'wide', name: 'second' });
    expect(below.children[0]?.config.teamLink).toMatchObject({
      tools: ['workspace.file'],
      roots: [workspace, workspace],
    });
    expect(below.children[0]?.config.permissions?.allow).toEqual(['read']);
  });
});

describe('ssh and contract for a child', () => {
  const config: Partial<AgentConfig> = {
    sshRead: true,
    contractChecks: true,
    permissions: { allow: ['read', 'ssh', 'contract', 'agents'], httpAllowHosts: ['api.test'] },
  };
  const grants = ['read', 'ssh', 'contract', 'agents'] as const;

  it('are not inherited', async () => {
    const { children, spawn } = lead(grants, config);
    expect((await spawn({})).granted).toEqual(['read']);
    expect(children[0]?.config.sshRead).toBeUndefined();
    expect(children[0]?.config.contractChecks).toBeUndefined();
    expect(children[0]?.config.permissions?.httpAllowHosts).toBeUndefined();
  });

  it('are given by name, with the parent hosts and every root a repository controls', async () => {
    const { children, spawn } = lead(grants, config);
    const result = await spawn({ tools: ['read', 'ssh', 'contract'], workspaceSubdir: 'part' });
    expect(result.granted).toEqual(['read', 'ssh', 'contract']);
    expect(children[0]?.config).toMatchObject({
      sshRead: true,
      contractChecks: true,
      permissions: { httpAllowHosts: ['api.test'] },
      teamLink: { roots: [workspace] },
    });
  });

  it('are refused when the parent does not hold them', async () => {
    const { spawn } = lead(['read', 'agents']);
    await expect(spawn({ tools: ['ssh'] })).rejects.toThrow('You do not hold ssh');
  });
});

describe('the agent.team schema', () => {
  it('is unchanged without agent files, and names the valid ones when there are any', () => {
    expect(schemaOf(lead(['read', 'agents']).tools)).toEqual(AGENT_TEAM_TOOL_INPUT_SCHEMA);
    agentFile('reviewer', []);
    agentFile('broken', ['surprise: yes']);
    const text = JSON.stringify(schemaOf(lead(['read', 'ssh', 'agents']).tools));
    expect(text).toContain('Names: reviewer.');
    expect(text).not.toContain('broken');
    expect(text).not.toContain('House style');
    expect(text).toContain('"ssh"');
    expect(text).not.toContain('"contract"');
  });
});

describe('readFileAgents', () => {
  it('is empty without the folder and unreadable when a file stands in its place', () => {
    expect(readFileAgents(workspace)).toEqual({ unreadable: false, agents: [], problems: [] });
    writeFileSync(path.join(workspace, '.clawai'), 'x');
    expect(readFileAgents(workspace)).toMatchObject({ unreadable: true, agents: [] });
  });

  it('reports a folder named like an agent, bytes that are not UTF-8 and an oversized file', () => {
    agentFile('good', []);
    const folder = path.join(workspace, '.clawai', 'agents');
    mkdirSync(path.join(folder, 'folder.md'));
    writeFileSync(path.join(folder, 'binary.md'), Uint8Array.from([0xff, 0xfe, 0x00]));
    writeFileSync(path.join(folder, 'huge.md'), 'x'.repeat(33 * 1024));
    const catalog = readFileAgents(workspace);
    expect(catalog.agents.map(({ name }) => name)).toEqual(['good']);
    expect(catalog.problems).toEqual([
      { name: 'binary', code: 'unreadable' },
      { name: 'folder', code: 'not-a-file' },
      { name: 'huge', code: 'too-large' },
    ]);
  });
});

describe('withinAgentFile', () => {
  const inner: AgentToolkit = { definitions: [], execute: () => ({}) };
  const mcp = (server: string, tool: string) => ({
    toolName: 'runtime.mcp',
    operation: 'call',
    arguments: { server, tool },
  });

  it('is the same toolkit without a list', () => {
    expect(withinAgentFile(inner, undefined)).toBe(inner);
  });

  it('admits one MCP tool, all of MCP, or none, exactly as named', async () => {
    const one = withinAgentFile(inner, ['mcp__tickets__get']);
    expect(await one.authorize?.(mcp('tickets', 'get'))).toBe(true);
    expect(await one.authorize?.(mcp('tickets', 'delete'))).toBe(false);
    expect(await withinAgentFile(inner, ['runtime.mcp']).authorize?.(mcp('a', 'b'))).toBe(true);
    const none = withinAgentFile(inner, []);
    expect(await none.authorize?.(mcp('a', 'b'))).toBe(false);
    expect(
      await none.authorize?.({ toolName: 'agent.team', operation: 'message', arguments: {} }),
    ).toBe(true);
  });
});
