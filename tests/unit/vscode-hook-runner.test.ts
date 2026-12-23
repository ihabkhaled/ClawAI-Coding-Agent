import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { VscodeHookRunner } from '../../src/infrastructure/vscode-hook-runner';

let directory = '';

beforeAll(async () => {
  directory = await mkdtemp(path.join(tmpdir(), 'claw-hook-'));
});

afterAll(async () => {
  // A stopped hook may still be leaving the folder for a moment; Windows refuses to remove it until then.
  await rm(directory, { force: true, recursive: true, maxRetries: 20, retryDelay: 100 });
});

function spec(script: string, timeoutMs = 20_000) {
  return {
    command: process.execPath,
    arguments: ['-e', script],
    timeoutMs,
    input: '{"event":"interrupt"}\n',
  };
}

const runner = new VscodeHookRunner(() => directory);

describe('VscodeHookRunner', () => {
  it('gives the hook its input and closes it, so reading to the end finishes', async () => {
    const script =
      "let text='';process.stdin.on('data',(part)=>{text+=part;});" +
      "process.stdin.on('end',()=>{process.exit(JSON.parse(text).event==='interrupt'?0:3);});";

    await expect(runner.run(spec(script))).resolves.toEqual({
      exitCode: 0,
      timedOut: false,
      output: '',
    });
  }, 30_000);

  it('survives a hook that exits without reading its input', async () => {
    await expect(runner.run(spec('process.exit(4)'))).resolves.toEqual({
      exitCode: 4,
      timedOut: false,
      output: '',
    });
  }, 30_000);

  it('reports a hung hook as timed out instead of throwing', async () => {
    await expect(runner.run(spec('setInterval(()=>{},1000)', 300))).resolves.toEqual({
      exitCode: undefined,
      timedOut: true,
    });
  }, 30_000);

  it('rejects when the run is already cancelled', async () => {
    await expect(runner.run(spec('setInterval(()=>{},1000)'), AbortSignal.abort())).rejects.toThrow(
      'cancelled',
    );
  }, 30_000);

  it('gives no exit code when no folder is open', async () => {
    await expect(new VscodeHookRunner(() => undefined).run(spec('0'))).resolves.toEqual({
      exitCode: undefined,
      timedOut: false,
    });
  });
});
