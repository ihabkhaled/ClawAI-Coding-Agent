#!/usr/bin/env node
// Runs the extension-host lane on the committed tree inside Linux under xvfb.
// `CLAW_TEST_VSCODE_VERSION=1.106.0 npm run test:host:container` runs the engine floor.
import { spawn, spawnSync } from 'node:child_process';
import process, { env } from 'node:process';

import {
  HOST_TEST_DOCKERFILE,
  HOST_TEST_IMAGE,
  hostTestRunArgs,
} from './host-tests-container-lib.mjs';

// Cached by Docker after the first build. Read from stdin, so no build context is sent.
const built = spawnSync('docker', ['build', '-q', '-t', HOST_TEST_IMAGE, '-'], {
  input: HOST_TEST_DOCKERFILE,
  stdio: ['pipe', 'inherit', 'inherit'],
  windowsHide: true,
});
if (built.status !== 0) process.exit(built.status ?? 1);

const archive = spawn('git', ['archive', 'HEAD'], {
  stdio: ['ignore', 'pipe', 'inherit'],
  windowsHide: true,
});
const docker = spawn('docker', hostTestRunArgs(env.CLAW_TEST_VSCODE_VERSION), {
  stdio: ['pipe', 'inherit', 'inherit'],
  windowsHide: true,
});
archive.stdout.pipe(docker.stdin);
docker.on('close', (code) => {
  process.exit(code ?? 1);
});
