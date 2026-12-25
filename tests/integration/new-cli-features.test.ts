import { writeFileSync } from 'node:fs';
import path from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { runHeadlessCli } from '../../src/headless/headless-cli';
import {
  capture,
  cleanupRuntimes,
  startRuntime,
  stateDir,
  workspace,
} from '../helpers/fake-runtime-server';

import type { FakeRuntime } from '../helpers/fake-runtime-server';

/** Command-line switches added in 1.150, run through the CLI entry point against the fake backend. */
afterEach(cleanupRuntimes);

const READ_PRIVATE = {
  toolName: 'workspace.file',
  operation: 'read',
  arguments: { path: 'private.txt' },
};

async function readPrivate(...extra: readonly string[]): Promise<FakeRuntime> {
  const runtime = await startRuntime({ tool: READ_PRIVATE });
  const root = workspace();
  writeFileSync(path.join(root, 'private.txt'), 'the-private-line');
  const code = await runHeadlessCli(
    ['-p', 'read the notes', '--allow-tools', 'read', ...extra],
    { CLAW_TOKEN: 't', CLAW_BACKEND_URL: runtime.url, CLAW_STATE_DIR: stateDir() },
    capture().io,
    { cwd: root },
  );
  expect(code).toBe(0);
  return runtime;
}

function submitted(runtime: FakeRuntime): string {
  return JSON.stringify(runtime.requests.find((entry) => entry.path.endsWith('/results'))?.body);
}

describe('new command-line switches', () => {
  it('reads the file without --private-exclude', async () => {
    expect(submitted(await readPrivate())).toContain('the-private-line');
  }, 20_000);

  it('--private-exclude keeps the file out of what is sent', async () => {
    const sent = submitted(await readPrivate('--private-exclude', 'private.txt'));
    expect(sent).not.toContain('the-private-line');
    expect(sent).toContain('"status"');
  }, 20_000);

  it('--limit refuses a value outside its range before any request', async () => {
    const runtime = await startRuntime();
    const { io, err } = capture();
    const code = await runHeadlessCli(
      ['-p', 'x', '--limit', 'searchMaxMatches=0'],
      { CLAW_TOKEN: 't', CLAW_BACKEND_URL: runtime.url, CLAW_STATE_DIR: stateDir() },
      io,
      { cwd: workspace() },
    );
    expect(code).toBe(2);
    expect(err.join('')).toContain('searchMaxMatches');
    expect(runtime.requests).toEqual([]);
  });
});
