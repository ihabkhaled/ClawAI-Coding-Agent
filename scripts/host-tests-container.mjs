#!/usr/bin/env node
// Runs the extension-host lane on the committed tree inside Linux under xvfb.
// `CLAW_TEST_VSCODE_VERSION=1.106.0 npm run test:host:container` runs the engine floor.
import { spawn } from 'node:child_process';
import process, { env } from 'node:process';

import { hostTestRunArgs } from './host-tests-container-lib.mjs';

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
