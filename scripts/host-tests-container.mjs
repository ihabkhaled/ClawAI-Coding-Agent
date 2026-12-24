#!/usr/bin/env node
// Runs an editor lane on the current tracked and staged files inside Linux under xvfb: the extension-host
// lane, or with the argument `vscode` the click-through lane.
// `CLAW_TEST_VSCODE_VERSION=1.106.0 npm run test:host:container` runs the engine floor.
import { spawn, spawnSync } from 'node:child_process';
import process, { argv, env } from 'node:process';

import {
  HOST_TEST_DOCKERFILE,
  HOST_TEST_IMAGE,
  hostTestRunArgs,
  parseUntrackedList,
  sendArchives,
} from './host-tests-container-lib.mjs';

// Refused before anything is built or started.
const runArguments = hostTestRunArgs(
  env.CLAW_TEST_VSCODE_VERSION,
  argv[2] ?? 'host',
  env.CLAW_CONTAINER_NAME,
  // CLAW_LANE_SPECS=tests/vscode-e2e/a.e2e.ts,tests/vscode-e2e/b.e2e.ts runs only those files.
  (env.CLAW_LANE_SPECS ?? '').split(',').filter((spec) => spec !== ''),
  // CLAW_LANE_REPEAT=5 runs each spec 5 times in the one container (a fresh editor each time).
  env.CLAW_LANE_REPEAT === undefined || env.CLAW_LANE_REPEAT === '' ? 1 : env.CLAW_LANE_REPEAT,
);

// Cached by Docker after the first build. Read from stdin, so no build context is sent.
const built = spawnSync('docker', ['build', '-q', '-t', HOST_TEST_IMAGE, '-'], {
  input: HOST_TEST_DOCKERFILE,
  stdio: ['pipe', 'inherit', 'inherit'],
  windowsHide: true,
});
if (built.status !== 0) process.exit(built.status ?? 1);

// A dirty tree is tested as it is. Archiving HEAD then would pass on the previous commit's code
// (2026-12-23: a green run here, a red one on GitHub). `stash create` changes no file and no ref.
// New untracked files follow in a second archive; nothing is added or stashed for them.
const untrackedRun = spawnSync('git', ['ls-files', '--others', '--exclude-standard', '-z'], {
  encoding: 'utf8',
  windowsHide: true,
});
if (untrackedRun.status !== 0) process.exit(untrackedRun.status ?? 1);
const untracked = parseUntrackedList(untrackedRun.stdout);
const snapshot = spawnSync('git', ['stash', 'create'], { encoding: 'utf8', windowsHide: true });
if (snapshot.status !== 0) process.exit(snapshot.status ?? 1);
const tree = snapshot.stdout.trim() || 'HEAD';
process.stdout.write(`editor lane on ${tree === 'HEAD' ? 'HEAD' : 'the working tree'}\n`);

const archive = spawn('git', ['archive', tree], {
  stdio: ['ignore', 'pipe', 'inherit'],
  windowsHide: true,
});
const docker = spawn('docker', runArguments, {
  stdio: ['pipe', 'inherit', 'inherit'],
  windowsHide: true,
});
if (untracked.length === 0) {
  archive.stdout.pipe(docker.stdin);
} else {
  process.stdout.write(`${untracked.length} untracked file(s) included\n`);
  // tar reads the NUL separated list from its stdin and writes the archive to stdout. Read whole first.
  const extra = spawnSync('tar', ['-cf', '-', '--null', '-T', '-'], {
    input: untracked.join('\0') + '\0',
    maxBuffer: 1024 * 1024 * 1024,
    windowsHide: true,
  });
  if (extra.status !== 0) process.exit(extra.status ?? 1);
  sendArchives(archive.stdout, extra.stdout, docker.stdin);
}
docker.on('close', (code) => {
  process.exit(code ?? 1);
});
