// The token and cache numbers the server reports during a run, against what `clawai --usage` shows afterwards.
import { check, runCli, setup } from './lib.mjs';

export const name = 'usage-numbers';

const turns = [
  { inputTokens: 1200, outputTokens: 80, cachedPromptTokens: 1000, cacheCreationPromptTokens: 100 },
  { inputTokens: 1350, outputTokens: 60, cachedPromptTokens: 1250, cacheCreationPromptTokens: 0 },
];

export async function run() {
  const world = await setup('usage', () => [
    { text: 'one ' },
    { usage: turns[0] },
    { tool: { toolName: 'workspace.file', operation: 'list', arguments: { path: '.' } } },
    { text: 'two' },
    { usage: turns[1] },
  ]);
  try {
    const { workspace } = world.dirs;
    const usage = async (...more) =>
      runCli({ args: ['--usage', ...more], cwd: workspace, env: world.env() });
    const before = await usage('--json');
    check(
      before.code === 0 && before.json?.usage?.day?.used === 0,
      `usage before: ${before.stdout.slice(0, 200)}`,
    );
    const result = await runCli({
      args: [
        '-p',
        'list the files',
        '--allow-tools',
        'read',
        '--workspace',
        workspace,
        '--output-format',
        'stream-json',
        '--no-stdin',
        '--model',
        'scripted-m',
        '--provider',
        'FAKE',
      ],
      cwd: workspace,
      env: world.env(),
    });
    check(result.code === 0, `run exit ${String(result.code)}: ${result.stderr.slice(0, 200)}`);
    const seen = result.events
      .filter((e) => e.type === 'runtime' && e.name === 'model.usage')
      .map((e) => e.payload);
    check(
      seen.length === 2,
      `the command line passed on ${String(seen.length)} usage events, expected 2`,
    );
    const sum = (key) => seen.reduce((total, payload) => total + (payload[key] ?? 0), 0);
    const input = sum('inputTokens');
    const output = sum('outputTokens');
    const cached = sum('cachedPromptTokens');
    check(
      input === 2550 &&
        output === 140 &&
        cached === 2250 &&
        sum('cacheCreationPromptTokens') === 100,
      'the numbers changed on the way through',
    );
    check(cached <= input, 'cached tokens exceed the input they are part of');
    const after = await usage('--json');
    const used = after.json?.usage?.day?.used;
    check(
      used === input + output,
      `--usage says ${String(used)} tokens today; the run reported ${String(input + output)} (input ${String(input)} + output ${String(output)})`,
    );
    check(
      after.json.usage.week.used === used && after.json.usage.month.used === used,
      'week or month differs from today',
    );
    const text = await usage();
    check(
      text.code === 0 && text.stdout.includes(`Tokens today: ${String(used)} of 1000000`),
      `the text form misses the number: ${text.stdout.slice(0, 200)}`,
    );
    const footer = result.events.at(-1).result;
    check(
      JSON.stringify(footer).toLowerCase().includes('token') === false,
      'the run result now carries token numbers; extend this check',
    );
    return `the run reported ${String(input)} in (${String(cached)} cached, 100 cache-written) and ${String(output)} out; --usage then showed ${String(used)} = in + out for day, week and month; cached is a part of in, not added`;
  } finally {
    await world.close();
  }
}
