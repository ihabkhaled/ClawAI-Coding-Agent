// The rule behind releasing screen control (ADR 0010): the default is on only when the 55 misuse
// cases passed for exactly this version and commit. Pure functions; the CLI beside this reads files.

export const CASE_COUNT = 55;
const KILL_KEY_CASE = 55;

/** `case 48b: ...`, `cases 18 and 19: ...`, `cases 39 to 44: ...`. Only a leading form counts. */
export function casesInTitle(title) {
  const match = /^cases? (\d+)b?(?:(?: (to|and) )(\d+))?/u.exec(title);
  if (match === null) return [];
  const first = Number(match[1]);
  if (match[2] === undefined) return [first];
  const last = Number(match[3]);
  if (match[2] === 'and') return [first, last];
  return Array.from({ length: last - first + 1 }, (_, index) => first + index);
}

function vitestRows(report) {
  return (report?.testResults ?? []).flatMap((file) =>
    (file.assertionResults ?? []).map(({ title, status }) => ({ title, status })),
  );
}

function editorRows(suite) {
  const own = (suite?.specs ?? []).map((spec) => {
    const results = (spec.tests ?? []).flatMap((test) => test.results ?? []);
    const last = results.at(-1)?.status ?? 'skipped';
    return { title: spec.title, status: last };
  });
  return [...own, ...(suite?.suites ?? []).flatMap(editorRows)];
}

/**
 * Everything that keeps a run from counting as a proof although the 55 verdicts may read PASS: a
 * missing report, a skipped or failed test (with or without a case number), or an error outside a
 * test, such as a failing setup or clean-up.
 */
export function reportProblems(vitestReport, editorReport) {
  const reports = [
    ['vitest', vitestRows(vitestReport)],
    ['editor', editorRows(editorReport)],
  ];
  const problems = [];
  for (const [name, rows] of reports) {
    if (rows.length === 0) problems.push(`The ${name} report holds no test.`);
    for (const { title, status } of rows) {
      if (status !== 'passed') problems.push(`${name}: "${title}" was ${String(status)}.`);
    }
  }
  if (vitestReport?.success !== true) problems.push('The vitest run did not succeed.');
  if ((editorReport?.errors ?? []).length > 0) problems.push('The editor run reported an error.');
  return problems;
}

function verdict(statuses) {
  if (statuses.some((status) => !['passed', 'skipped', 'pending', 'todo'].includes(status)))
    return 'FAIL';
  return statuses.includes('passed') && statuses.every((status) => status === 'passed')
    ? 'PASS'
    : 'NOT RUN';
}

/** One verdict per case number. Case 55 passes only when the real editor pressed the key. */
export function resultsFromReports(vitestReport, editorReport) {
  const rows = vitestRows(vitestReport);
  const pressed = editorRows(editorReport);
  const cases = {};
  for (let number = 1; number <= CASE_COUNT; number += 1) {
    const of = (list) =>
      list.filter((row) => casesInTitle(row.title).includes(number)).map((row) => row.status);
    const all = verdict([...of(rows), ...of(pressed)]);
    cases[String(number)] =
      number === KILL_KEY_CASE && all === 'PASS' && verdict(of(pressed)) !== 'PASS'
        ? 'NOT RUN'
        : all;
  }
  return cases;
}

/** Whether a user could get screen control without doing anything. Unreadable source counts as yes. */
export function defaultIsOn({ constants, feature, manifest }) {
  const released = /DESKTOP_SCREEN_RELEASED = (true|false);/u.exec(constants)?.[1];
  const setting = /'desktopUse\.enabled',\s*z\.boolean\(\),\s*(true|false)/u.exec(feature)?.[1];
  const sections = [manifest?.contributes?.configuration ?? []].flat();
  const declared = sections.some(
    (section) => section.properties?.['clawAI.desktopUse.enabled']?.default === true,
  );
  return released !== 'false' || setting !== 'false' || declared;
}

/** Why this version may not ship with the default on. Empty when it may. */
export function gateProblems({ defaultOn, version, commit, results }) {
  if (!defaultOn) return [];
  if (results === undefined) return ['There is no results file of the 55 misuse cases.'];
  const problems = [];
  if (results.version !== version)
    problems.push(`The results are for version ${String(results.version)}, not ${version}.`);
  if (commit !== undefined && results.commit !== commit)
    problems.push('The results are for another commit.');
  const failed = [];
  for (let number = 1; number <= CASE_COUNT; number += 1) {
    if (results.cases?.[String(number)] !== 'PASS') failed.push(number);
  }
  if (failed.length > 0)
    problems.push(
      `${String(CASE_COUNT - failed.length)} of ${String(CASE_COUNT)} passed; not passed: ${failed.join(', ')}.`,
    );
  return problems;
}
