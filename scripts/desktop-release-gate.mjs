#!/usr/bin/env node
// `node scripts/desktop-release-gate.mjs proof` fails unless all 55 cases ran and passed just now,
//   with no skipped or failed test, whether screen control is released or not.
// `node scripts/desktop-release-gate.mjs check [results.json]` fails the build unless it may ship.
// `node scripts/desktop-release-gate.mjs image-hash` prints the hash to pin beside the image digest.
import { existsSync, readFileSync } from 'node:fs';
import process, { argv, env } from 'node:process';

import { desktopImageSourceHash } from './desktop-image-source.mjs';
import { defaultIsOn, gateProblems, reportProblems } from './desktop-release-gate-lib.mjs';

const read = (path) => readFileSync(path, 'utf8');
const manifest = JSON.parse(read('package.json'));
const defaultOn = defaultIsOn({
  constants: read('src/core/desktop-screen.constants.ts'),
  feature: read('src/services/features/desktop-screen-feature.ts'),
  manifest,
});

const json = (path) => (existsSync(path) ? JSON.parse(read(path)) : undefined);
const problemsFor = (on) =>
  gateProblems({
    defaultOn: on,
    version: manifest.version,
    commit: env.GITHUB_SHA,
    results: json(file),
  });

const [, , command = 'check', file = 'builds/desktop-screen-results.json'] = argv;
if (command === 'image-hash') {
  process.stdout.write(`${desktopImageSourceHash('.')}\n`);
} else if (command === 'proof') {
  const problems = [
    ...problemsFor(true),
    ...reportProblems(json('builds/desktop-vitest.json'), json('builds/desktop-editor.json')),
  ];
  if (problems.length > 0) {
    process.stderr.write(`The 55 misuse cases are not proven.\n${problems.join('\n')}\n`);
    process.exit(1);
  }
  process.stdout.write(`Screen control: all 55 cases ran and passed for ${manifest.version}.\n`);
} else {
  const problems = problemsFor(defaultOn);
  if (problems.length > 0) {
    process.stderr.write(`Screen control may not ship on by default.\n${problems.join('\n')}\n`);
    process.exit(1);
  }
  process.stdout.write(
    defaultOn
      ? `Screen control: 55 of 55 passed for ${manifest.version}.\n`
      : 'Screen control is off by default: the release rule asks for nothing.\n',
  );
}
