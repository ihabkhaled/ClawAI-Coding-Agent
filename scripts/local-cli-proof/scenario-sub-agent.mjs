// A project sub-agent from .clawai/agents: the lead spawns it, the child runs on its own thread, reads a file, and reports back.
import { check, runCli, setup, writeText } from './lib.mjs';

export const name = 'sub-agent';

const MARK = 'REVIEWER-GUIDANCE-MARK';

function script({ prompt }) {
  if (prompt.includes(MARK)) {
    return [
      { tool: { toolName: 'workspace.file', operation: 'read', arguments: { path: 'notes.txt' } } },
      { usage: { inputTokens: 40, outputTokens: 5 } },
      { text: 'The notes say: all good.' },
    ];
  }
  return [
    { text: 'Asking the reviewer. ' },
    {
      tool: {
        toolName: 'agent.team',
        operation: 'spawn',
        arguments: {
          name: 'rev',
          agent: 'reviewer',
          task: 'Read notes.txt and report what it says.',
        },
      },
    },
    {
      tool: {
        toolName: 'agent.team',
        operation: 'wait',
        arguments: { names: ['rev'], timeoutMs: 60_000 },
      },
    },
    { tool: { toolName: 'agent.team', operation: 'result', arguments: { name: 'rev' } } },
    { text: 'The reviewer is done.' },
  ];
}

export async function run() {
  const world = await setup('sub-agent', script);
  try {
    const { workspace } = world.dirs;
    await writeText(`${workspace}/notes.txt`, 'all good\n');
    await writeText(
      `${workspace}/.clawai/agents/reviewer.md`,
      `---\nname: reviewer\ndescription: Reads a file and reports.\ntools: workspace.file\n---\n${MARK}: only read, never edit.\n`,
    );
    const result = await runCli({
      args: [
        '-p',
        'Ask the reviewer to read notes.txt',
        '--allow-tools',
        'read,agents',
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
    check(result.code === 0, `exit ${String(result.code)}: ${result.stderr.slice(0, 300)}`);
    const types = result.events.map((event) => event.type);
    check(types.includes('agent.spawned'), 'no agent.spawned event');
    const finished = result.events.find((event) => event.type === 'agent.finished');
    check(finished?.state === 'completed', `child did not complete: ${JSON.stringify(finished)}`);
    check(
      world.fake.runs.length === 2,
      `expected 2 runs on the server, got ${String(world.fake.runs.length)}`,
    );
    const [lead, child] = world.fake.runs;
    check(lead.threadId !== child.threadId, 'the child shares the lead thread');
    check(child.body.prompt.includes(MARK), 'the agent file text did not reach the child prompt');
    const read = child.results.get('inv-1');
    check(
      read?.status === 'succeeded' && JSON.stringify(read.structured).includes('all good'),
      'the child could not read notes.txt',
    );
    const report = JSON.stringify(lead.results.get('inv-3')?.structured ?? '');
    check(
      report.includes('completed') || report.includes('all good'),
      `the lead got no child report: ${report.slice(0, 300)}`,
    );
    return 'child ran on its own thread with the agent file text, read notes.txt, and the lead got its report';
  } finally {
    await world.close();
  }
}
