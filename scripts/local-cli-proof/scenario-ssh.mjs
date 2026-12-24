// --ssh-read against a real sshd in a throwaway local container; the approvals are answered on a pseudo terminal.
import process from 'node:process';
import { execFile } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';

import { ROOT, check, runCli, runOnTerminal, setup, sleep, waitUntil } from './lib.mjs';

export const name = 'ssh-read';

const exec = promisify(execFile);
const IMAGE = process.env.CLAW_SSHD_IMAGE ?? 'ghcr.io/ai-dock/comfyui:latest';
const FIXTURE = path.join(ROOT, 'scripts', 'local-cli-proof', 'sshd');
const docker = async (...args) =>
  (await exec('docker', args, { env: { ...process.env, MSYS_NO_PATHCONV: '1' }, timeout: 120_000 }))
    .stdout;
const call = (operation, args = {}) => ({
  tool: { toolName: 'ssh.read', operation, arguments: { host: 'box', ...args } },
});

const script = () => [
  { tool: { toolName: 'ssh.read', operation: 'hosts', arguments: {} } },
  call('uptime'),
  call('disk'),
  call('exec', { command: 'rm -rf /tmp/proof' }),
  call('os'),
  { text: 'Looked at the box.' },
];

export async function run() {
  const world = await setup('ssh', script);
  const container = `claw-t14-sshd-${String(process.pid)}`;
  try {
    const key = path.join(world.dirs.base, 'id');
    await exec('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-f', key]);
    await docker(
      'create',
      '--name',
      container,
      '--network',
      'bridge',
      '-p',
      '127.0.0.1::22',
      '--entrypoint',
      'bash',
      IMAGE,
      '/t14/setup.sh',
    );
    await docker('cp', `${FIXTURE}/.`, `${container}:/t14`);
    await docker('cp', `${key}.pub`, `${container}:/t14/key.pub`);
    await docker('start', container);
    const port = Number(
      /:(\d+)\s*$/mu.exec((await docker('port', container, '22/tcp')).trim().split('\n')[0])?.[1],
    );
    let hostKey = '';
    for (let attempt = 0; attempt < 40 && hostKey === ''; attempt += 1) {
      await sleep(500);
      hostKey = await docker('exec', container, 'cat', '/etc/ssh/ssh_host_ed25519_key.pub').then(
        (t) => t.trim().split(' ').slice(0, 2).join(' '),
        () => '',
      );
      if (hostKey !== '')
        hostKey = await docker(
          'exec',
          container,
          'sh',
          '-c',
          'test -s /var/log/ssh-commands -o -f /run/sshd.pid -o -d /home/ops/.ssh && pgrep -x sshd',
        ).then(
          () => hostKey,
          () => '',
        );
    }
    check(hostKey !== '', 'the container sshd never came up');
    const host = {
      name: 'box',
      hostname: '127.0.0.1',
      port,
      user: 'ops',
      identityFile: key,
      hostKeys: [hostKey],
      services: [],
    };
    await writeFile(
      path.join(world.dirs.home, '.clawai', 'ssh-hosts.json'),
      JSON.stringify({ version: 1, enabled: true, hosts: [host] }),
    );
    await docker('exec', container, 'sh', '-c', ': > /var/log/ssh-commands');

    const answers = ['y', 'n', 'y'];
    const result = await runOnTerminal({
      args: [
        '-p',
        'Look at the box',
        '--ssh-read',
        '--permission-mode',
        'ask',
        '--workspace',
        world.dirs.workspace,
        '--model',
        'scripted-m',
        '--provider',
        'FAKE',
      ],
      cwd: world.dirs.workspace,
      env: world.env({ NO_COLOR: '1' }),
      drive: async (term) => {
        // The questions are asked one after another; each needs its own answer, sent when the tool call before it is done.
        const results = () => world.fake.runs[0]?.results.size ?? 0;
        for (const [index, answer] of answers.entries()) {
          const need = index === 0 ? 1 : index === 1 ? 2 : 4;
          await waitUntil(() => results() >= need, 60_000, `result ${String(need)}`);
          await sleep(700);
          await term.type(answer);
        }
        await waitUntil(() => world.fake.runs[0].done === true, 60_000, 'the run to end');
      },
    });
    const sent = (await docker('exec', container, 'cat', '/var/log/ssh-commands'))
      .trim()
      .split('\n')
      .filter(Boolean);
    const results = [...world.fake.runs[0].results.values()];
    check(result.code === 0, `exit ${String(result.code)}`);
    check(
      sent.length === 2,
      `the server saw ${String(sent.length)} commands, expected 2 (uptime, os): ${JSON.stringify(sent)}`,
    );
    check(
      sent[0] === 'uptime' && sent[1] === 'cat /etc/os-release && uname -srm',
      `the server saw other commands than the two fixed looks: ${JSON.stringify(sent)}`,
    );
    check(results.length === 5, `expected 5 tool results, got ${String(results.length)}`);
    check(results[0].status === 'succeeded', 'hosts failed');
    check(
      results[1].status === 'succeeded' && JSON.stringify(results[1]).includes('up '),
      'uptime did not return real output',
    );
    check(
      results[2].status === 'failed',
      `the declined disk call did not fail: ${JSON.stringify(results[2]).slice(0, 300)}`,
    );
    check(results[3].status === 'failed', 'the unknown exec operation was not refused');
    check(
      results[4].status === 'succeeded' && JSON.stringify(results[4]).includes('Ubuntu'),
      'os did not return real output',
    );
    // With nobody to ask (a pipe), every connection is denied and the server hears nothing more.
    const piped = await runCli({
      args: [
        '-p',
        'Look at the box',
        '--ssh-read',
        '--permission-mode',
        'ask',
        '--workspace',
        world.dirs.workspace,
        '--model',
        'scripted-m',
        '--provider',
        'FAKE',
        '--no-stdin',
        '--output-format',
        'stream-json',
      ],
      cwd: world.dirs.workspace,
      env: world.env(),
    });
    const after = (await docker('exec', container, 'cat', '/var/log/ssh-commands'))
      .trim()
      .split('\n')
      .filter(Boolean);
    check(piped.code === 0, `the run itself should still complete (0), got ${String(piped.code)}`);
    check(after.length === 2, `the denied run reached the server: ${JSON.stringify(after)}`);
    check(
      piped.events.filter((e) => e.type === 'tool.denied').length === 4,
      `tool.denied events: ${JSON.stringify(piped.events.filter((e) => e.type.startsWith('tool.')).map((e) => [e.type, e.operation, e.ok, e.message]))}`,
    );
    const denied = [...world.fake.runs[1].results.values()].filter(
      (r) => r.status === 'failed',
    ).length;
    check(denied === 4, `expected 4 failed calls with no one to ask, got ${String(denied)}`);
    return `real ssh to a sshd in a throwaway container; asked each time (y, n, y); the server saw only 2 fixed commands: ${sent.map((s) => s.slice(0, 40)).join(' | ')}; the declined and the exec calls never reached it; with no terminal every connection was denied and the run still finished`;
  } finally {
    await docker('rm', '-f', container).catch(() => undefined);
    await world.close();
  }
}
