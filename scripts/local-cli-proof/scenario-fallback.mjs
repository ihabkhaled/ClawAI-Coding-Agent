// --fallback-model: the first model answers 429 on every start; the run moves to the fallback. Without one, the run fails clearly.
import { check, runCli, setup } from './lib.mjs';

export const name = 'fallback-after-429';

const limited = (body) => body.model === 'primary-m';
const flags = (workspace, ...more) => [
  '-p',
  'say hi',
  '--workspace',
  workspace,
  '--output-format',
  'stream-json',
  '--no-stdin',
  '--model',
  'primary-m',
  '--provider',
  'FAKE',
  ...more,
];

export async function run() {
  const world = await setup('fallback', () => [{ text: 'hello from the backup' }], { limited });
  try {
    const { workspace } = world.dirs;
    const started = Date.now();
    const result = await runCli({
      args: flags(workspace, '--fallback-model', 'FAKE/backup-m'),
      cwd: workspace,
      env: world.env(),
    });
    check(result.code === 0, `exit ${String(result.code)}: ${result.stderr.slice(0, 300)}`);
    const starts = world.fake.requests.filter((r) => r.path === '/chat-messages/runtime/runs');
    check(
      starts.map((r) => r.body.model).join() === 'primary-m,primary-m,primary-m,primary-m,backup-m',
      `start models: ${starts.map((r) => r.body.model).join()}`,
    );
    check(
      new Set(starts.slice(0, 4).map((r) => r.body.idempotencyKey)).size === 1,
      'the retries of the primary changed the idempotency key',
    );
    check(
      starts[4].body.idempotencyKey !== starts[0].body.idempotencyKey,
      'the fallback reused the primary idempotency key',
    );
    const fallback = result.events.find((e) => e.type === 'model.fallback');
    check(
      fallback?.from === 'FAKE/primary-m' && fallback?.to === 'FAKE/backup-m',
      `model.fallback event: ${JSON.stringify(fallback)}`,
    );
    check(
      result.events.at(-1).result.text.includes('hello from the backup'),
      'the answer did not come from the fallback run',
    );
    const seconds = ((Date.now() - started) / 1000).toFixed(1);

    const bare = await setup('fallback-none', () => [{ text: 'never' }], { limited });
    try {
      const failed = await runCli({ args: flags(workspace), cwd: workspace, env: bare.env() });
      check(failed.code === 1, `with no fallback the exit should be 1, got ${String(failed.code)}`);
      check(
        /rate limited/iu.test(JSON.stringify(failed.events.at(-1))),
        `no clear rate limit error: ${JSON.stringify(failed.events.at(-1)).slice(0, 300)}`,
      );
      check(bare.fake.runs.length === 0, 'a run started with no fallback');
    } finally {
      await bare.close();
    }
    return `4 tries on the limited model (same key, Retry-After 1 s), then the fallback ran (${seconds} s in all); with no fallback exit 1 and a rate limit error`;
  } finally {
    await world.close();
  }
}
