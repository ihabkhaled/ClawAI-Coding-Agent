#!/usr/bin/env node
// Runs the 55 screen control misuse cases on an isolated machine and writes
// builds/desktop-screen-results.json (scripts/desktop-release-gate.mjs reads it).
//
//   node scripts/desktop-abuse-lane.mjs inside   on a throwaway Linux machine with its own Docker,
//                                                xvfb and xdotool (the CI job)
//   node scripts/desktop-abuse-lane.mjs          on a workstation: the same, inside a throwaway
//                                                privileged container with its own Docker engine
//
// The lab never gets the host's Docker socket, a host folder or a model. CLAW_LAB_PREFIX names it.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import process, { argv, env } from 'node:process';

import { resultsFromReports } from './desktop-release-gate-lib.mjs';

const RESULTS = 'builds/desktop-screen-results.json';
const CONSTANTS = 'src/core/desktop-screen.constants.ts';
const LAB_IMAGE = 'clawai-desktop-abuse-lab';
// invariant(unit-table): the longest one step of the lane may take, image builds included.
const STEP_TIMEOUT_MS = 3_600_000;

const LAB_DOCKERFILE = [
  'FROM mcr.microsoft.com/playwright:v1.62.1-noble',
  'RUN apt-get update && apt-get install -y --no-install-recommends docker.io docker-buildx xdotool xvfb libglib2.0-bin git \\',
  '  && rm -rf /var/lib/apt/lists/* && usermod -aG docker pwuser',
  '',
].join('\n');

const run = (command, args, options = {}) =>
  spawnSync(command, args, {
    stdio: 'inherit',
    timeout: STEP_TIMEOUT_MS,
    windowsHide: true,
    ...options,
  }).status ?? 1;

function must(command, args, options) {
  const status = run(command, args, options);
  if (status !== 0) throw new Error(`${command} ${args[0] ?? ''} failed (${String(status)})`);
}

const json = (path) => (existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : undefined);

/** The test reports are the only source of the verdicts: a failing run still writes them. */
function inside() {
  if (process.platform !== 'linux') throw new Error('The inside lane needs a Linux machine.');
  const source = readFileSync(CONSTANTS, 'utf8');
  const lab = { ...env, CLAW_DESKTOP_LAB: '1' };
  const reports = { vitest: 'builds/desktop-vitest.json', editor: 'builds/desktop-editor.json' };
  mkdirSync('builds', { recursive: true });
  // A report left by an earlier run must never stand in for this one.
  for (const stale of [RESULTS, ...Object.values(reports)]) rmSync(stale, { force: true });
  must('docker', ['build', '-q', '-t', 'clawai-desktop-t16:local', 'resources/desktop']);
  must('docker', [
    'build',
    '-q',
    '-t',
    'clawai-desktop-t16-app:local',
    'resources/desktop/test-app',
  ]);
  run(
    'npx',
    [
      'vitest',
      'run',
      '--config',
      'vitest.process.config.ts',
      'tests/live-process/desktop',
      '--reporter=default',
      '--reporter=json',
      `--outputFile.json=${reports.vitest}`,
    ],
    { env: lab },
  );
  try {
    // Only this build of the lab has the switch on; the source is put back below.
    writeFileSync(
      CONSTANTS,
      source.replace('DESKTOP_SCREEN_RELEASED = false', 'DESKTOP_SCREEN_RELEASED = true'),
    );
    must('npm', ['run', 'package'], { env: lab });
    run(
      'xvfb-run',
      [
        '-a',
        'npx',
        'playwright',
        'test',
        'tests/vscode-e2e/desktop-killkey.e2e.ts',
        '--config',
        'playwright.vscode.config.ts',
        '--reporter=list,json',
      ],
      { env: { ...lab, PLAYWRIGHT_JSON_OUTPUT_NAME: reports.editor } },
    );
  } finally {
    writeFileSync(CONSTANTS, source);
  }
  const cases = resultsFromReports(json(reports.vitest), json(reports.editor));
  const results = {
    version: JSON.parse(readFileSync('package.json', 'utf8')).version,
    commit: env.GITHUB_SHA ?? env.CLAW_LAB_COMMIT ?? 'uncommitted',
    ranAt: new Date().toISOString(),
    cases,
  };
  writeFileSync(RESULTS, `${JSON.stringify(results, null, 2)}\n`);
  const passed = Object.values(cases).filter((value) => value === 'PASS').length;
  process.stdout.write(`${String(passed)} of 55 passed. Written to ${RESULTS}\n`);
}

/** The working tree as it is: tracked and new files, never ignored ones. */
function archive() {
  const listed = spawnSync(
    'git',
    ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
    {
      encoding: 'utf8',
      maxBuffer: 1 << 28,
      windowsHide: true,
    },
  );
  // builds/ holds old packaged releases, more than a gigabyte, and the lane makes its own.
  const files = listed.stdout
    .split('\0')
    .filter((file) => file !== '' && !file.startsWith('builds/') && existsSync(file));
  const packed = spawnSync('tar', ['-cf', '-', '--null', '-T', '-'], {
    input: `${files.join('\0')}\0`,
    maxBuffer: 1 << 30,
    windowsHide: true,
  });
  if (packed.status !== 0) throw new Error('Could not pack the working tree.');
  return packed.stdout;
}

// cgroup v2 lets the inner engine limit its containers only when no process sits in the root
// group, so move them aside before delegating the controllers (what Docker's own `dind` does).
const NESTED_DOCKER = [
  'if [ -f /sys/fs/cgroup/cgroup.controllers ]; then',
  '  mkdir -p /sys/fs/cgroup/init',
  '  xargs -rn1 </sys/fs/cgroup/cgroup.procs >/sys/fs/cgroup/init/cgroup.procs || true',
  "  sed -e 's/ / +/g' -e 's/^/+/' </sys/fs/cgroup/cgroup.controllers >/sys/fs/cgroup/cgroup.subtree_control",
  'fi',
  'exec dockerd >/var/log/dockerd.log 2>&1',
].join('\n');

function outside() {
  const name = `${env.CLAW_LAB_PREFIX ?? 'claw'}-desktop-abuse`;
  const head = spawnSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8', windowsHide: true });
  must('docker', ['build', '-t', LAB_IMAGE, '-'], {
    input: LAB_DOCKERFILE,
    stdio: ['pipe', 'inherit', 'inherit'],
  });
  run('docker', ['rm', '--force', name], { stdio: 'ignore' });
  // Privileged for the engine inside it; no host socket, no host folder, gone afterwards.
  must('docker', [
    'run',
    '--detach',
    '--privileged',
    '--init',
    '--name',
    name,
    '--shm-size=1g',
    '--volume',
    '/var/lib/docker',
    LAB_IMAGE,
    'bash',
    '-c',
    NESTED_DOCKER,
  ]);
  try {
    must('docker', ['exec', '-i', name, 'bash', '-c', 'mkdir /w && tar -x -C /w'], {
      input: archive(),
      stdio: ['pipe', 'inherit', 'inherit'],
    });
    const commit = head.stdout.trim();
    const script = [
      'set -e',
      'for i in $(seq 60); do docker info >/dev/null 2>&1 && break; sleep 1; done',
      'docker info >/dev/null',
      'chown -R pwuser /w && cd /w',
      `runuser -u pwuser -- env HOME=/tmp/home CLAW_EDITOR_NO_SANDBOX=1 DONT_PROMPT_WSL_INSTALL=1 CLAW_LAB_COMMIT=${commit} ` +
        "bash -c 'npm ci --ignore-scripts --no-audit --no-fund && node scripts/desktop-abuse-lane.mjs inside'",
    ].join('\n');
    run('docker', ['exec', name, 'bash', '-c', script]);
    mkdirSync('builds', { recursive: true });
    for (const file of [RESULTS, 'builds/desktop-vitest.json', 'builds/desktop-editor.json']) {
      run('docker', ['cp', `${name}:/w/${file}`, file]);
    }
  } finally {
    run('docker', ['rm', '--force', '--volumes', name], { stdio: 'ignore' });
  }
}

try {
  if (argv[2] === 'inside') inside();
  else outside();
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
}
