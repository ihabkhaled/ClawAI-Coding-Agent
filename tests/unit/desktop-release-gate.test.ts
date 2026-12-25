import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import {
  CASE_COUNT,
  casesInTitle,
  defaultIsOn,
  gateProblems,
  reportProblems,
  resultsFromReports,
} from '../../scripts/desktop-release-gate-lib.mjs';

const OFF = {
  constants: 'export const DESKTOP_SCREEN_RELEASED = false;',
  feature: "settingOn: userSetting('desktopUse.enabled', z.boolean(), false),",
  manifest: { contributes: { configuration: { properties: {} } } },
};

const allPass = (): Record<string, string> =>
  Object.fromEntries(Array.from({ length: CASE_COUNT }, (_, i) => [String(i + 1), 'PASS']));

const results = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  version: '2.0.0',
  commit: 'abc',
  cases: allPass(),
  ...over,
});

describe('which case a test title proves', () => {
  it.each([
    ['case 11: a call before consent', [11]],
    ['case 48b: the helper itself is frozen', [48]],
    ['cases 18 and 19: the organization says no', [18, 19]],
    ['cases 39 to 44: argument abuse', [39, 40, 41, 42, 43, 44]],
    ['starts nothing when the user says no (cases 11, 49)', []],
  ])('%s', (title, numbers) => {
    expect(casesInTitle(title)).toEqual(numbers);
  });
});

describe('reading the two test reports', () => {
  const vitest = (rows: [string, string][]): unknown => ({
    testResults: [{ assertionResults: rows.map(([title, status]) => ({ title, status })) }],
  });
  const editor = (title: string, status: string): unknown => ({
    suites: [{ suites: [{ specs: [{ title, tests: [{ results: [{ status }] }] }] }] }],
  });

  it('fails a case when any of its tests failed, and marks a skipped one not run', () => {
    const cases = resultsFromReports(
      vitest([
        ['case 1: a', 'passed'],
        ['case 26: b', 'passed'],
        ['case 26b: c', 'failed'],
        ['case 2: d', 'skipped'],
      ]),
      undefined,
    );
    expect([cases['1'], cases['26'], cases['2'], cases['3']]).toEqual([
      'PASS',
      'FAIL',
      'NOT RUN',
      'NOT RUN',
    ]);
  });

  it('counts case 55 only when the key was pressed in the editor', () => {
    const command = vitest([['case 55: stop while the agent is typing', 'passed']]);
    expect(resultsFromReports(command, undefined)['55']).toBe('NOT RUN');
    expect(resultsFromReports(command, editor('case 55: the kill key', 'skipped'))['55']).toBe(
      'NOT RUN',
    );
    expect(resultsFromReports(command, editor('case 55: the kill key', 'passed'))['55']).toBe(
      'PASS',
    );
  });
});

describe('the default may be on only with 55 of 55 for this version', () => {
  const input = { defaultOn: true, version: '2.0.0', commit: 'abc' };

  it('asks for nothing while the default is off', () => {
    expect(gateProblems({ ...input, defaultOn: false, results: undefined })).toEqual([]);
  });

  it('accepts a full pass of the same version and commit', () => {
    expect(gateProblems({ ...input, results: results() })).toEqual([]);
  });

  it.each([
    ['no results file', undefined],
    ['another version', results({ version: '1.9.0' })],
    ['another commit', results({ commit: 'def' })],
    ['one failure', results({ cases: { ...allPass(), 31: 'FAIL' } })],
    ['one case missing', results({ cases: { ...allPass(), 55: undefined } })],
    ['an empty file', {}],
  ])('refuses %s', (_name, found) => {
    expect(gateProblems({ ...input, results: found })).not.toEqual([]);
  });

  it('sees every way of switching the default on, and treats unreadable source as on', () => {
    expect(defaultIsOn(OFF)).toBe(false);
    expect(defaultIsOn({ ...OFF, constants: OFF.constants.replace('false', 'true') })).toBe(true);
    expect(defaultIsOn({ ...OFF, feature: OFF.feature.replace('false', 'true') })).toBe(true);
    expect(
      defaultIsOn({
        ...OFF,
        manifest: {
          contributes: {
            configuration: { properties: { 'clawAI.desktopUse.enabled': { default: true } } },
          },
        },
      }),
    ).toBe(true);
    expect(defaultIsOn({ ...OFF, constants: 'renamed' })).toBe(true);
    expect(defaultIsOn({ ...OFF, feature: 'renamed' })).toBe(true);
  });

  it('reads the real sources of this repository', () => {
    const real = {
      constants: readFileSync('src/core/desktop-screen.constants.ts', 'utf8'),
      feature: readFileSync('src/services/features/desktop-screen-feature.ts', 'utf8'),
      manifest: JSON.parse(readFileSync('package.json', 'utf8')) as unknown,
    };
    // While it is off, CI has nothing to run. Turning it on makes CI demand the 55.
    expect(typeof defaultIsOn(real)).toBe('boolean');
    expect(readFileSync('.github/workflows/ci.yml', 'utf8')).toContain(
      'node scripts/desktop-release-gate.mjs check',
    );
  });
});

describe('a run proves the cases only when nothing was skipped or failed', () => {
  const vitest = (status: string, success = true): unknown => ({
    success,
    testResults: [{ assertionResults: [{ title: 'case 1: a', status }] }],
  });
  const editor = (status: string | undefined, errors: unknown[] = []): unknown => ({
    errors,
    suites: [
      { specs: [{ title: 'case 55: key', tests: [{ results: status ? [{ status }] : [] }] }] },
    ],
  });

  it('accepts two clean reports', () => {
    expect(reportProblems(vitest('passed'), editor('passed'))).toEqual([]);
  });

  it.each([
    ['a skipped test', vitest('skipped'), editor('passed')],
    ['a pending test', vitest('pending'), editor('passed')],
    ['a failed test', vitest('failed'), editor('passed')],
    ['an editor test that never ran', vitest('passed'), editor(undefined)],
    ['a failing clean-up', vitest('passed', false), editor('passed')],
    ['an editor error outside the test', vitest('passed'), editor('passed', [{}])],
    ['no vitest report', undefined, editor('passed')],
    ['no editor report', vitest('passed'), undefined],
  ])('refuses %s', (_name, first, second) => {
    expect(reportProblems(first, second)).not.toEqual([]);
  });
});

describe('the CI job that runs the cases', () => {
  const workflow = readFileSync('.github/workflows/ci.yml', 'utf8').replaceAll('\r\n', '\n');
  const job = workflow.slice(
    workflow.indexOf('  desktop-screen-gate:'),
    workflow.indexOf('\n  package:'),
  );

  it('always runs them and demands the proof', () => {
    expect(job).toContain('node scripts/desktop-abuse-lane.mjs inside');
    expect(job).toContain('node scripts/desktop-release-gate.mjs proof');
    expect(job).not.toContain('steps.gate');
    expect(job).not.toContain('continue-on-error');
    expect(workflow).toContain('- desktop-screen-gate');
  });

  it('holds no secret, only reads, and pins every action to a commit', () => {
    expect(job).toContain('contents: read');
    expect(job).not.toMatch(/: write|secrets\./u);
    const actions = [...job.matchAll(/uses: (\S+)/gu)].map((match) => match[1]);
    expect(actions.length).toBeGreaterThan(0);
    for (const action of actions) expect(action).toMatch(/@[0-9a-f]{40}$/u);
  });
});
