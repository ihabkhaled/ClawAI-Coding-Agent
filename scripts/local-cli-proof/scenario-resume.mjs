// --resume, --continue, and follow-up messages (including one typed during a run) in `clawai chat`.
import { setTimeout } from 'node:timers';
import { check, runCli, runOnTerminal, setup } from './lib.mjs';

export const name = 'resume-and-follow-ups';

const common = ['--model', 'scripted-m', '--provider', 'FAKE'];

export async function run() {
  const world = await setup('resume', ({ n }) => [
    ...(n === 5 ? [{ hold: 'slow' }] : []),
    { text: `reply ${String(n)}` },
  ]);
  try {
    const { workspace } = world.dirs;
    const base = (...more) => ['--workspace', workspace, ...common, ...more];
    const first = await runCli({
      args: ['-p', 'first question', '--output-format', 'json', '--no-stdin', ...base()],
      cwd: workspace,
      env: world.env(),
    });
    check(first.code === 0, `first run exit ${String(first.code)}: ${first.stderr.slice(0, 200)}`);
    const thread = first.json?.threadId;
    check(thread === 'thread-1', `first run thread: ${String(thread)}`);

    const second = await runCli({
      args: [
        '-p',
        'second question',
        '--resume',
        thread,
        '--output-format',
        'json',
        '--no-stdin',
        ...base(),
      ],
      cwd: workspace,
      env: world.env(),
    });
    check(
      second.code === 0 && second.json?.threadId === thread,
      `--resume left the thread: ${JSON.stringify(second.json)}`,
    );
    const third = await runCli({
      args: [
        '-p',
        'third question',
        '--continue',
        '--output-format',
        'json',
        '--no-stdin',
        ...base(),
      ],
      cwd: workspace,
      env: world.env(),
    });
    check(
      third.code === 0 && third.json?.threadId === thread,
      `--continue left the thread: ${JSON.stringify(third.json)}`,
    );
    check(
      world.fake.threads.length === 1,
      `a new thread was made: ${String(world.fake.threads.length)} threads`,
    );
    check(
      world.fake.runs.map((r) => r.body.threadId).join() === 'thread-1,thread-1,thread-1',
      'runs 1-3 were not all on thread-1',
    );

    // A different workspace must not pick this thread up with --continue.
    const other = await runCli({
      args: [
        '-p',
        'x',
        '--continue',
        '--output-format',
        'json',
        '--no-stdin',
        '--workspace',
        world.dirs.home,
        ...common,
      ],
      cwd: world.dirs.home,
      env: world.env(),
    });
    check(
      other.code === 2,
      `--continue in another workspace should be a usage error (2), got ${String(other.code)}`,
    );

    // The chat: --continue, a follow-up, text typed while a run works (dropped), a redirect, then /exit.
    const chat = await runOnTerminal({
      args: ['chat', ...base('--continue')],
      cwd: workspace,
      env: world.env({ NO_COLOR: '1' }),
      drive: async (term) => {
        // ConPTY repaints only what changed, so the screen text cannot say when a run is over; the server can.
        const idle = async (runs) => {
          await waitFor(
            () => world.fake.runs.length === runs && world.fake.runs[runs - 1].done === true,
            `run ${String(runs)} to finish`,
          );
          await new Promise((resolve) => setTimeout(resolve, 600));
        };
        await new Promise((resolve) => setTimeout(resolve, 2500));
        await term.type('follow up one');
        await idle(4);
        await term.type('long running question');
        await waitFor(() => world.fake.isWaiting('slow'), 'the held run');
        await term.type('typed while it runs');
        await new Promise((resolve) => setTimeout(resolve, 500));
        world.fake.release('slow');
        await idle(5);
        await term.type('actually do this instead');
        await idle(6);
        await term.type('/thread');
        await term.waitFor('thread-1', 0, 10_000);
        await term.type('/exit');
      },
    });
    check(chat.code === 0, `chat exit ${String(chat.code)}`);
    const prompts = world.fake.runs.slice(3).map((r) => r.body.prompt);
    check(
      prompts.length === 3,
      `chat made ${String(prompts.length)} runs, expected 3: ${JSON.stringify(prompts)}`,
    );
    check(
      prompts[0] === 'follow up one' &&
        prompts[1] === 'long running question' &&
        prompts[2] === 'actually do this instead',
      `prompts were ${JSON.stringify(prompts)}`,
    );
    check(
      world.fake.runs.every((r) => r.body.threadId === thread),
      'a chat follow-up left the thread',
    );
    check(
      !prompts.some((p) => p.includes('typed while it runs')),
      'text typed during a run became a prompt',
    );
    return 'resume and continue kept thread-1 (no new thread; another workspace has no thread to continue); chat follow-ups stayed on it; text typed during a run was dropped and the next message redirected';
  } finally {
    await world.close();
  }
}

async function waitFor(test, label) {
  const end = Date.now() + 30_000;
  while (!test()) {
    if (Date.now() > end) throw new Error(`timed out waiting for ${label}`);
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}
