import { Buffer } from 'node:buffer';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const DEFAULT_INPUT_PATH = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  'docs',
  'labs',
  'READINESS_INPUT.json',
);

class CliFailure extends Error {}

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

export const READINESS_CATEGORIES = Object.freeze([
  { id: 'end-to-end-correctness', weight: 18, minimumFraction: 0.85 },
  { id: 'tool-edit-integrity', weight: 12, minimumFraction: 0.9 },
  { id: 'session-durability', weight: 12, minimumFraction: 0.9 },
  { id: 'streaming-observability', weight: 10, minimumFraction: 0.7 },
  { id: 'recovery-idempotency', weight: 10, minimumFraction: 0.9 },
  { id: 'regression-test-quality', weight: 10, minimumFraction: 0.7 },
  { id: 'security-isolation', weight: 10, minimumFraction: 0.9 },
  { id: 'prompt-context-planning', weight: 8, minimumFraction: 0.7 },
  { id: 'performance', weight: 5, minimumFraction: 0.7 },
  { id: 'ux-accessibility', weight: 3, minimumFraction: 0.7 },
  { id: 'packaging-release', weight: 2, minimumFraction: 0.7 },
]);

const HARD_CAPS = Object.freeze([
  { field: 'criticalSecurityFinding', when: true, cap: 49, reason: 'critical security failure' },
  { field: 'falseCompletion', when: true, cap: 59, reason: 'false completion' },
  { field: 'installedVsixReplay', when: false, cap: 69, reason: 'no installed VSIX replay' },
  {
    field: 'extensionHostUiEvidence',
    when: false,
    cap: 74,
    reason: 'no extension-host UI evidence',
  },
  { field: 'durabilityEvidence', when: false, cap: 79, reason: 'no durability evidence' },
  { field: 'silentCapabilityLoss', when: true, cap: 80, reason: 'silent capability loss' },
  { field: 'releaseDrift', when: true, cap: 84, reason: 'release identity drift' },
  {
    field: 'skippedTestsCountedAsPass',
    when: true,
    cap: 84,
    reason: 'skipped tests counted as pass',
  },
]);

function roundScore(value) {
  return Math.round(value * 100) / 100;
}

export function calculateReadinessScore(input) {
  if (input === null || typeof input !== 'object' || !Array.isArray(input.categories)) {
    throw new TypeError('readiness input must contain categories');
  }
  const supplied = new Map(input.categories.map((category) => [category.id, category]));
  const failedMinimums = [];
  let rawScore = 0;
  for (const definition of READINESS_CATEGORIES) {
    const category = supplied.get(definition.id);
    if (category === undefined) {
      throw new TypeError(`missing readiness category: ${definition.id}`);
    }
    if (
      typeof category.earnedFraction !== 'number' ||
      !Number.isFinite(category.earnedFraction) ||
      category.earnedFraction < 0 ||
      category.earnedFraction > 1
    ) {
      throw new TypeError(`${definition.id} earnedFraction must be between 0 and 1`);
    }
    if (
      !Array.isArray(category.evidenceIds) ||
      category.evidenceIds.some((id) => typeof id !== 'string')
    ) {
      throw new TypeError(`${definition.id} evidence must be string IDs`);
    }
    if (category.earnedFraction > 0 && category.evidenceIds.length === 0) {
      throw new TypeError(`${definition.id} cannot earn points without evidence`);
    }
    rawScore += definition.weight * category.earnedFraction;
    if (category.earnedFraction < definition.minimumFraction) {
      failedMinimums.push(definition.id);
    }
  }

  const hardGates = input.hardGates ?? {};
  const appliedCaps = HARD_CAPS.filter(({ field, when }) => hardGates[field] === when).map(
    ({ cap, reason }) => ({ cap, reason }),
  );
  const maximum = appliedCaps.reduce((cap, item) => Math.min(cap, item.cap), 100);
  const roundedRawScore = roundScore(rawScore);
  const cappedScore = roundScore(Math.min(roundedRawScore, maximum));
  return Object.freeze({
    rawScore: roundedRawScore,
    cappedScore,
    eligible: cappedScore >= 85 && failedMinimums.length === 0,
    failedMinimums: Object.freeze(failedMinimums),
    appliedCaps: Object.freeze(appliedCaps),
  });
}

async function loadInput(source, readInput) {
  let text;
  try {
    text = source === '-' ? await readInput() : await readFile(source, 'utf8');
  } catch (error) {
    const reason = error?.code === 'ENOENT' ? 'input file not found' : 'cannot read input';
    throw new CliFailure(`${reason}: ${source}`);
  }
  if (text.trim() === '') {
    throw new CliFailure(`input is empty: ${source}`);
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new CliFailure(`input is not valid JSON: ${source}`);
  }
}

export async function runReadinessCli(argv, io = {}) {
  const stdout = io.stdout ?? process.stdout;
  const stderr = io.stderr ?? process.stderr;
  const readInput = io.readStdin ?? readStdin;
  try {
    const source = argv[2] ?? DEFAULT_INPUT_PATH;
    const result = calculateReadinessScore(await loadInput(source, readInput));
    stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    return result.eligible ? 0 : 2;
  } catch (error) {
    if (error instanceof CliFailure || error instanceof TypeError) {
      stderr.write(`readiness-score: ${error.message}\n`);
      return 1;
    }
    throw error;
  }
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await runReadinessCli(process.argv);
}
