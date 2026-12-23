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
} from './host-tests-container-lib.mjs';

// Refused before anything is built or started.
const runArguments = hostTestRunArgs(env.CLAW_TEST_VSCODE_VERSION, argv[2] ?? 'host');

// Cached by Docker after the first build. Read from stdin, so no build context is sent.
const built = spawnSync('docker', ['build', '-q', '-t', HOST_TEST_IMAGE, '-'], {
  input: HOST_TEST_DOCKERFILE,
  stdio: ['pipe', 'inherit', 'inherit'],
  windowsHide: true,
});
if (built.status !== 0) process.exit(built.status ?? 1);

// A dirty tree is tested as it is. Archiving HEAD then would pass on the previous commit's code
// (2026-12-23: a green run here, a red one on GitHub). `stash create` changes no file and no ref.
const untracked = spawnSync('git', ['ls-files', '--others', '--exclude-standard'], {
  encoding: 'utf8',
  windowsHide: true,
}).stdout.trim();
if (untracked !== '') {
  process.stderr.write(`git add these first, or they are not tested:\n${untracked}\n`);
  process.exit(1);
}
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
archive.stdout.pipe(docker.stdin);
docker.on('close', (code) => {
  process.exit(code ?? 1);
});
