import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { classifiedOperation } from '../../src/core/runtime/runtime-operation-classification';
import {
  ContractToolExecutor,
  contractToolDefinition,
} from '../../src/infrastructure/contract-tool-executor';
import { sshReadSwitchedOn } from '../../src/infrastructure/ssh-read-inventory-file';
import { sshReadToolDefinition } from '../../src/infrastructure/ssh-read-tool-executor';
import { RuntimePolicyV2Adapter } from '../../src/services/runtime-policy-v2-adapter';

import type { PolicyRequest } from '../../src/core/policy-v2';
import type { ToolInvocation } from '../../src/core/runtime/runtime-tool-contracts';

const folders: string[] = [];
const folder = (): string => {
  const made = mkdtempSync(path.join(tmpdir(), 'claw-wave-'));
  folders.push(made);
  return made;
};
afterEach(() => {
  for (const made of folders.splice(0)) rmSync(made, { recursive: true, force: true });
});

function invocation(toolName: string, operation: string, args: object): ToolInvocation {
  return {
    schemaVersion: '2.0',
    invocationId: 'invocation:wave',
    runId: 'runtime:wave',
    turnId: 'turn:wave',
    toolName,
    toolVersion: '1.0.0',
    operation,
    arguments: args as ToolInvocation['arguments'],
    targetId: 'target:workspace',
    epochs: { account: 1, workspace: 1, target: 1, policy: 1 },
    idempotencyKey: 'idempotency:wave',
    requestedAt: '2026-12-05T00:00:00.000Z',
  };
}

const spec = JSON.stringify({
  openapi: '3.0.0',
  info: { title: 'T' },
  paths: { '/items': { get: {}, post: {} } },
});

function contract(enabled: boolean, root: string): ContractToolExecutor {
  return new ContractToolExecutor(
    { enabled: () => enabled, httpAllowHosts: () => ['example.com'] },
    () => root,
  );
}

describe('workspace.contract wiring', () => {
  it('refuses every call while switched off', async () => {
    const call = invocation('workspace.contract', 'list', { path: 'api.json' });
    await expect(contract(false, folder()).execute(call)).rejects.toThrow('is off');
  });

  it('lists operations and sends nothing', async () => {
    const root = folder();
    writeFileSync(path.join(root, 'api.json'), spec);
    const output = await contract(true, root).execute(
      invocation('workspace.contract', 'list', { path: 'api.json' }),
    );
    expect(output.structured?.operations).toHaveLength(2);
  });

  it('says which path items it could not read, in the list and in the check', async () => {
    const root = folder();
    writeFileSync(
      path.join(root, 'api.json'),
      JSON.stringify({ openapi: '3.0.0', paths: { '/pets': { $ref: './pets.json' } } }),
    );
    const tool = contract(true, root);

    const list = await tool.execute(invocation('workspace.contract', 'list', { path: 'api.json' }));
    const check = await tool.execute(
      invocation('workspace.contract', 'check', { path: 'api.json', url: 'http://example.com' }),
    );

    expect(list.structured).toMatchObject({ operations: [], unread: ['/pets'] });
    expect(check.structured).toMatchObject({ ok: false, notRun: 1, unread: ['/pets'] });
  });

  it('needs a base url to check, and never a host outside the allow list', async () => {
    const root = folder();
    writeFileSync(path.join(root, 'api.json'), spec);
    const tool = contract(true, root);
    await expect(
      tool.execute(invocation('workspace.contract', 'check', { path: 'api.json' })),
    ).rejects.toThrow('needs url');
    const output = await tool.execute(
      invocation('workspace.contract', 'check', { path: 'api.json', url: 'http://other.test' }),
    );
    expect(output.structured).toMatchObject({ ok: false, passed: 0, refused: 1, skipped: 1 });
  });

  it('never sends to a host only the file names', async () => {
    const root = folder();
    const collection = {
      info: { schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json' },
      item: [{ name: 'a', request: { method: 'GET', url: 'http://example.com/a' } }],
    };
    writeFileSync(path.join(root, 'c.json'), JSON.stringify(collection));
    const output = await contract(true, root).execute(
      invocation('workspace.contract', 'check', { path: 'c.json', url: 'http://other.test' }),
    );
    expect(output.structured).toMatchObject({ passed: 0 });
    expect(JSON.stringify(output.structured)).not.toContain('"url":"http://example.com');
  });
});

describe('ssh.read wiring', () => {
  it('is offered only for an inventory that says enabled', () => {
    const home = folder();
    expect(sshReadSwitchedOn(home)).toBe(false);
    mkdirSync(path.join(home, '.clawai'));
    const file = path.join(home, '.clawai', 'ssh-hosts.json');
    writeFileSync(file, JSON.stringify({ version: 1, enabled: false, hosts: [] }));
    expect(sshReadSwitchedOn(home)).toBe(false);
    writeFileSync(file, JSON.stringify({ version: 1, enabled: true, hosts: [] }));
    expect(sshReadSwitchedOn(home)).toBe(true);
    writeFileSync(file, 'not json');
    expect(sshReadSwitchedOn(home)).toBe(false);
  });

  it('classifies every declared operation of both tools', () => {
    for (const definition of [sshReadToolDefinition, contractToolDefinition]) {
      for (const operation of definition.operations) {
        expect(classifiedOperation(definition.name, operation)).toBeDefined();
      }
    }
  });
});

describe('the approval request', () => {
  function build(detail: string | undefined) {
    const approve = vi.fn(
      async (_request: PolicyRequest, _signal?: AbortSignal, _detail?: string) => false,
    );
    const adapter = new RuntimePolicyV2Adapter(
      {
        accountId: () => 'account:test',
        backendOrigin: () => 'https://claw.local',
        workspaceId: () => 'workspace:test',
        workspaceRoot: () => 'D:/workspace',
        mode: () => 'ASK',
        workspaceTrusted: () => true,
        userPresent: () => true,
        organizationPolicy: () => undefined,
        describeApproval: async () => detail,
        approve,
      },
      {
        load: async () => ({
          deniedEffects: [],
          maximumRisk: 'R4',
          requireApproval: [],
          rules: [],
        }),
      },
    );
    return { adapter, approve };
  }

  it('shows the host and unit of an SSH read', async () => {
    const { adapter, approve } = build(undefined);
    await adapter.evaluate(
      invocation('ssh.read', 'service-logs', { host: 'web', service: 'nginx.service' }),
    );
    expect(approve.mock.calls[0]?.[0].subject?.command).toBe(
      'ssh web service-logs nginx.service (lines: 100)',
    );
  });

  it('carries the described detail beside the subject, not inside it', async () => {
    const { adapter, approve } = build('Command: node server.js');
    await adapter.evaluate(invocation('runtime.mcp', 'call', { server: 's', tool: 't' }));
    expect(approve.mock.calls[0]?.[2]).toBe('Command: node server.js');
    expect(approve.mock.calls[0]?.[0].subject?.command ?? '').not.toContain('server.js');
  });
});
