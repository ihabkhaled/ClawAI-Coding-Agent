import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { lifecycleHookSchema } from '../../src/core/lifecycle-hook';
import { VscodeHookRunner } from '../../src/infrastructure/vscode-hook-runner';
import { LifecycleHookService } from '../../src/services/lifecycle-hook-service';

import type { LifecycleHook } from '../../src/core/lifecycle-hook.types';

/**
 * The "run a command after the agent edits a file" feature is an `after-tool`
 * hook. These tests start real child processes in a real temporary folder.
 */
let directory = '';

beforeAll(async () => {
  directory = await mkdtemp(path.join(tmpdir(), 'claw-after-edit-'));
});

afterAll(async () => {
  await rm(directory, { force: true, recursive: true, maxRetries: 20, retryDelay: 100 });
});

function afterEdit(script: string): LifecycleHook {
  return lifecycleHookSchema.parse({
    event: 'after-tool',
    command: process.execPath,
    arguments: ['-e', script],
    toolGlob: 'workspace.files',
  });
}

function service(hooks: LifecycleHook[], timeoutMs?: number) {
  return new LifecycleHookService({
    runner: new VscodeHookRunner(() => directory),
    hooks: () => hooks,
    trusted: () => true,
    log: () => undefined,
    ...(timeoutMs === undefined ? {} : { timeoutMs }),
  });
}

describe('the after-edit command (an after-tool hook), with real processes', () => {
  it('runs in the project folder and gets the event on standard input', async () => {
    const script =
      "const fs=require('fs');let t='';process.stdin.on('data',(d)=>{t+=d;});" +
      "process.stdin.on('end',()=>{fs.writeFileSync('seen.txt',process.cwd()+'|'+t);});";

    await service([afterEdit(script)]).run('after-tool', 'workspace.files');

    const seen = await readFile(path.join(directory, 'seen.txt'), 'utf8');
    expect(seen).toContain('"event":"after-tool"');
    expect(seen).toContain('"toolName":"workspace.files"');
  }, 30_000);

  it('does not run for a tool the glob does not name', async () => {
    const hook = afterEdit("require('fs').writeFileSync('other.txt','x')");

    await service([hook]).run('after-tool', 'workspace.command');

    await expect(readFile(path.join(directory, 'other.txt'), 'utf8')).rejects.toThrow();
  }, 30_000);

  it('shows the agent a failing command, its exit code and its output', async () => {
    const script = "console.error('lint: 3 errors in a.ts');process.exit(2)";

    const decision = await service([afterEdit(script)]).run('after-tool', 'workspace.files');

    expect(decision.blocked).toBe(false);
    expect(decision.detail).toContain('exit code 2');
    expect(decision.detail).toContain('lint: 3 errors in a.ts');
  }, 30_000);

  it('says nothing when the command passes', async () => {
    const decision = await service([afterEdit('process.exit(0)')]).run(
      'after-tool',
      'workspace.files',
    );

    expect(decision).toEqual({ blocked: false, reason: 'passed' });
  }, 30_000);

  it('caps what a noisy command can put in front of the agent', async () => {
    const script = "process.stdout.write('x'.repeat(500000));process.exit(1)";

    const decision = await service([afterEdit(script)]).run('after-tool', 'workspace.files');

    expect(decision.detail).toBeDefined();
    expect((decision.detail ?? '').length).toBeLessThan(4_000);
  }, 30_000);

  it('tells the agent when the command hangs and is stopped', async () => {
    const decision = await service([afterEdit('setInterval(()=>{},1000)')], 400).run(
      'after-tool',
      'workspace.files',
    );

    expect(decision.blocked).toBe(false);
    expect(decision.reason).toBe('timed-out');
    expect(decision.detail).toContain('timed out');
  }, 30_000);

  it('runs once for a batch of edits, and once more so the last edit is checked', async () => {
    const script =
      "const fs=require('fs');fs.appendFileSync('runs.txt','r\\n');" +
      'setTimeout(()=>process.exit(0),400);';
    const subject = service([afterEdit(script)]);

    await Promise.all([1, 2, 3, 4, 5].map(() => subject.run('after-tool', 'workspace.files')));

    const runs = (await readFile(path.join(directory, 'runs.txt'), 'utf8')).trim().split('\n');
    expect(runs.length).toBeLessThanOrEqual(2);
    expect(runs.length).toBeGreaterThanOrEqual(1);
  }, 30_000);

  it('stops the command at once when the run is stopped', async () => {
    const controller = new AbortController();
    const pending = service([afterEdit('setInterval(()=>{},1000)')]).run(
      'after-tool',
      'workspace.files',
      controller.signal,
    );
    setTimeout(() => {
      controller.abort();
    }, 200);

    const started = Date.now();
    await pending;

    expect(Date.now() - started).toBeLessThan(5_000);
  }, 30_000);
});
