// A cut connection in the middle of a run: a local proxy between the command line and the fake server is stopped and started again.
import { readFile } from 'node:fs/promises';

import { check, runCli, setup, sleep, startTcpProxy, waitUntil } from './lib.mjs';

export const name = 'cut-connection';

const script = () => [
  { text: 'Writing a. ' },
  {
    tool: {
      toolName: 'workspace.file',
      operation: 'create',
      arguments: { path: 'a.txt', content: 'first' },
    },
  },
  { hold: 'cut' },
  {
    tool: {
      toolName: 'workspace.file',
      operation: 'create',
      arguments: { path: 'b.txt', content: 'second' },
    },
  },
  { text: 'Both written.' },
];

export async function run() {
  const world = await setup('cut', script);
  const proxy = await startTcpProxy({ target: world.fake.port });
  try {
    const { workspace } = world.dirs;
    const url = `http://127.0.0.1:${String(proxy.port)}/api/v1`;
    const running = runCli({
      args: [
        '-p',
        'write a.txt then b.txt',
        '--allow-tools',
        'read,write',
        '--workspace',
        workspace,
        '--output-format',
        'stream-json',
        '--no-stdin',
        '--model',
        'scripted-m',
        '--provider',
        'FAKE',
        '--backend-url',
        url,
      ],
      cwd: workspace,
      env: world.env({ CLAW_BACKEND_URL: url }),
      timeoutMs: 100_000,
    });
    await waitUntil(() => world.fake.isWaiting('cut'), 30_000, 'the run to reach the cut point');
    const streamsBefore = world.fake.requests.filter((r) =>
      r.path.startsWith('/chat-messages/stream/'),
    ).length;
    await proxy.stop();
    await sleep(2_500);
    await proxy.start();
    await sleep(500);
    world.fake.release('cut');
    const result = await running;
    check(
      result.code === 0,
      `exit ${String(result.code)} after the cut: ${result.stderr.slice(0, 300)}`,
    );
    const streams = world.fake.requests.filter((r) => r.path.startsWith('/chat-messages/stream/'));
    check(streams.length > streamsBefore, 'the command line never reconnected to the stream');
    check(
      streams.at(-1).query.includes('after=') && !streams.at(-1).query.includes('after=0'),
      `the reconnect did not resume from the last event: ${streams.at(-1).query}`,
    );
    check(
      (await readFile(`${workspace}/a.txt`, 'utf8')) === 'first' &&
        (await readFile(`${workspace}/b.txt`, 'utf8')) === 'second',
      'a file is missing or wrong',
    );
    const calls = result.events.filter((e) => e.type === 'tool.call');
    check(
      calls.length === 2,
      `each tool must run exactly once, saw ${String(calls.length)} tool.call events`,
    );
    check(
      world.fake.runs.length === 1 && world.fake.runs[0].results.size === 2,
      'the cut started a second run or lost a result',
    );
    check(result.events.at(-1)?.result?.outcome === 'completed', 'the run did not complete');
    return `proxy down 2.5 s mid-run; the stream reconnected from the last event, ${String(streams.length - streamsBefore)} reconnect request(s), both tools ran once, run completed`;
  } finally {
    await proxy.stop().catch(() => undefined);
    await world.close();
  }
}
