import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import test from 'node:test';
import { URL, fileURLToPath } from 'node:url';

import {
  READINESS_CATEGORIES,
  calculateReadinessScore,
} from '../../scripts/labs/readiness-score.mjs';

function completeInput() {
  return {
    categories: READINESS_CATEGORIES.map(({ id }) => ({
      id,
      earnedFraction: 1,
      evidenceIds: [`${id}-proof`],
    })),
    hardGates: {
      criticalSecurityFinding: false,
      falseCompletion: false,
      installedVsixReplay: true,
      extensionHostUiEvidence: true,
      durabilityEvidence: true,
      silentCapabilityLoss: false,
      releaseDrift: false,
      skippedTestsCountedAsPass: false,
    },
  };
}

test('defines the exact eleven categories with weights totaling 100', () => {
  assert.equal(READINESS_CATEGORIES.length, 11);
  assert.equal(
    READINESS_CATEGORIES.reduce((total, category) => total + category.weight, 0),
    100,
  );
});

test('scores a fully evidenced input at 100', () => {
  const result = calculateReadinessScore(completeInput());
  assert.equal(result.rawScore, 100);
  assert.equal(result.cappedScore, 100);
  assert.equal(result.eligible, true);
});

test('applies the installed VSIX and critical security caps', () => {
  const noVsix = completeInput();
  noVsix.hardGates.installedVsixReplay = false;
  assert.equal(calculateReadinessScore(noVsix).cappedScore, 69);
  const securityFailure = completeInput();
  securityFailure.hardGates.criticalSecurityFinding = true;
  assert.equal(calculateReadinessScore(securityFailure).cappedScore, 49);
});

test('does not award points without evidence', () => {
  const input = completeInput();
  input.categories[0].evidenceIds = [];
  assert.throws(() => calculateReadinessScore(input), /evidence/u);
});

test('rejects an otherwise high score when a category minimum fails', () => {
  const input = completeInput();
  const performance = input.categories.find(({ id }) => id === 'performance');
  performance.earnedFraction = 0.69;
  const result = calculateReadinessScore(input);
  assert.equal(result.rawScore >= 85, true);
  assert.equal(result.eligible, false);
  assert.deepEqual(result.failedMinimums, ['performance']);
});

test('uses the most restrictive cap and records every applicable cap', () => {
  const input = completeInput();
  input.hardGates.installedVsixReplay = false;
  input.hardGates.releaseDrift = true;
  input.hardGates.skippedTestsCountedAsPass = true;
  const result = calculateReadinessScore(input);
  assert.equal(result.cappedScore, 69);
  assert.deepEqual(
    result.appliedCaps.map(({ cap }) => cap),
    [69, 84, 84],
  );
});

test('enforces the checked-in production readiness claim', async () => {
  const input = JSON.parse(
    await readFile(new URL('../../docs/labs/READINESS_INPUT.json', import.meta.url), 'utf8'),
  );
  const result = calculateReadinessScore(input);
  assert.equal(result.rawScore, 92.35);
  assert.equal(result.cappedScore, 92.35);
  assert.equal(result.eligible, true);
  assert.deepEqual(result.failedMinimums, []);
  assert.deepEqual(result.appliedCaps, []);
});

const SCRIPT_PATH = fileURLToPath(
  new URL('../../scripts/labs/readiness-score.mjs', import.meta.url),
);

function runCli(args, input) {
  return spawnSync(process.execPath, [SCRIPT_PATH, ...args], { encoding: 'utf8', input });
}

async function withTempFile(name, content, check) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'readiness-score-'));
  try {
    const file = path.join(dir, name);
    await writeFile(file, content, 'utf8');
    await check(file);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function assertCliFailure(result, reason) {
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /^readiness-score: /u);
  assert.match(result.stderr, reason);
  assert.equal(result.stderr.trimEnd().split('\n').length, 1);
}

test('cli fails clearly when the input file is missing', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'readiness-score-'));
  try {
    assertCliFailure(runCli([path.join(dir, 'absent.json')]), /not found/u);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('cli fails clearly on an empty file', async () => {
  await withTempFile('empty.json', '', (file) => assertCliFailure(runCli([file]), /empty/u));
});

test('cli fails clearly on invalid JSON', async () => {
  await withTempFile('bad.json', '{not json', (file) =>
    assertCliFailure(runCli([file]), /not valid JSON/u),
  );
});

test('cli fails clearly on an empty object', async () => {
  await withTempFile('object.json', '{}', (file) =>
    assertCliFailure(runCli([file]), /categories/u),
  );
});

test('cli fails clearly on empty categories', async () => {
  await withTempFile('categories.json', '{"categories":[]}', (file) =>
    assertCliFailure(runCli([file]), /missing readiness category/u),
  );
});

test('cli scores the committed input and exits 0', () => {
  const result = runCli([]);
  assert.equal(result.status, 0);
  assert.equal(result.stderr, '');
  assert.equal(JSON.parse(result.stdout).eligible, true);
});

test('cli prints the result and exits 2 when valid but not eligible', async () => {
  const input = {
    categories: READINESS_CATEGORIES.map(({ id }) => ({ id, earnedFraction: 0, evidenceIds: [] })),
  };
  await withTempFile('zero.json', JSON.stringify(input), (file) => {
    const result = runCli([file]);
    assert.equal(result.status, 2);
    assert.equal(result.stderr, '');
    assert.equal(JSON.parse(result.stdout).eligible, false);
  });
});

test('cli reads stdin when the path is a dash', () => {
  const result = runCli(['-'], JSON.stringify(completeInput()));
  assert.equal(result.status, 0);
  assert.equal(JSON.parse(result.stdout).cappedScore, 100);
});

test('every evidence id in the checked-in input is a row of the experiment registry', async () => {
  const read = (name) => readFile(new URL(`../../docs/labs/${name}`, import.meta.url), 'utf8');
  const input = JSON.parse(await read('READINESS_INPUT.json'));
  const registry = await read('EXPERIMENT_REGISTRY.md');
  const rows = new Set([...registry.matchAll(/^\| ([A-Z]+-\d+)\s/gmu)].map((match) => match[1]));
  const ids = input.categories.flatMap((category) => category.evidenceIds);
  assert.ok(ids.length > 0);
  assert.deepEqual(
    ids.filter((id) => !rows.has(id)),
    [],
  );
});
