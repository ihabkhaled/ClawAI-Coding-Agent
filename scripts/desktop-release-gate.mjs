#!/usr/bin/env node
// `node scripts/desktop-release-gate.mjs needed` prints true or false: must the 55 cases run?
// `node scripts/desktop-release-gate.mjs check [results.json]` fails the build unless it may ship.
// `node scripts/desktop-release-gate.mjs image-hash` prints the hash to pin beside the image digest.
import { existsSync, readFileSync } from 'node:fs';
import process, { argv, env } from 'node:process';

import { desktopImageSourceHash } from './desktop-image-source.mjs';
import { defaultIsOn, gateProblems } from './desktop-release-gate-lib.mjs';

const read = (path) => readFileSync(path, 'utf8');
const manifest = JSON.parse(read('package.json'));
const defaultOn = defaultIsOn({
  constants: read('src/core/desktop-screen.constants.ts'),
  feature: read('src/services/features/desktop-screen-feature.ts'),
  manifest,
});

const [, , command = 'check', file = 'builds/desktop-screen-results.json'] = argv;
if (command === 'image-hash') {
  process.stdout.write(`${desktopImageSourceHash('.')}\n`);
} else if (command === 'needed') {
  process.stdout.write(`${String(defaultOn)}\n`);
} else {
  const problems = gateProblems({
    defaultOn,
    version: manifest.version,
    commit: env.GITHUB_SHA,
    results: existsSync(file) ? JSON.parse(read(file)) : undefined,
  });
  if (problems.length > 0) {
    process.stderr.write(`Screen control may not ship on by default.\n${problems.join('\n')}\n`);
    process.exit(1);
  }
  process.stdout.write(
    defaultOn
      ? `Screen control: 55 of 55 passed for ${manifest.version}.\n`
      : 'Screen control is off by default: nothing to prove.\n',
  );
}
