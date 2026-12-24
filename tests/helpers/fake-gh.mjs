// A fake `gh` for tests: plain node, no dependencies. It speaks to the fake GitHub server
// named by FAKE_GH_API, with {owner}/{repo} taken from FAKE_GH_REPO ("owner/name").
// It never needs a real credential and never contacts the real GitHub.
/* global process, fetch, URLSearchParams */

const api = process.env.FAKE_GH_API ?? '';
const [owner = 'fake-owner', repo = 'fake-repo'] = (process.env.FAKE_GH_REPO ?? '').split('/');
const args = process.argv.slice(2);

class HttpFailure extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function fail(text, code = 1) {
  process.stderr.write(`${text}\n`);
  process.exit(code);
}

function flag(name) {
  const at = args.indexOf(name);
  return at >= 0 ? args[at + 1] : undefined;
}

function has(name) {
  return args.includes(name);
}

async function call(method, path, body, accept) {
  if (api === '') fail('gh: FAKE_GH_API is not set');
  const filled = path.replace('{owner}', owner).replace('{repo}', repo);
  const response = await fetch(`${api}/${filled.replace(/^\//u, '')}`, {
    method,
    headers: { accept: accept ?? 'application/json', 'content-type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  if (!response.ok) {
    let message = text;
    try {
      message = JSON.parse(text).message ?? text;
    } catch {
      // keep the raw text
    }
    throw new HttpFailure(response.status, message);
  }
  return text;
}

const repoPath = (rest) => `repos/${owner}/${repo}/${rest}`;
const json = async (path) => JSON.parse(await call('GET', path));
const pick = (item, fields) => Object.fromEntries(fields.map((f) => [f, item[f] ?? null]));
const fieldList = () => (flag('--json') ?? '').split(',').filter((f) => f !== '');
const out = (value) => process.stdout.write(`${JSON.stringify(value)}\n`);

const login = (person) => ({ login: person });
function prView(pull) {
  return {
    ...pull,
    state: pull.merged ? 'MERGED' : pull.state.toUpperCase(),
    author: login(pull.author),
    comments: pull.comments.map((c) => ({ author: login(c.author), body: c.body })),
    reviews: pull.reviews.map((r) => ({ author: login(r.author), state: r.state, body: r.body })),
    files: pull.files.map((f) => ({
      path: f.path,
      additions: f.additions,
      deletions: f.deletions,
    })),
    url: pull.html_url,
  };
}

const BUCKETS = { success: 'pass', neutral: 'skipping', skipped: 'skipping', cancelled: 'cancel' };
function bucket(run) {
  if (run.status !== 'completed') return 'pending';
  return BUCKETS[run.conclusion] ?? 'fail';
}

async function prChecks(number) {
  const pull = await json(repoPath(`pulls/${number}`));
  const rows = [];
  for (let page = 1; page < 50; page += 1) {
    const answer = await json(
      repoPath(`commits/${pull.headRefOid}/check-runs?per_page=100&page=${page}`),
    );
    rows.push(...answer.check_runs);
    if (rows.length >= answer.total_count || answer.check_runs.length === 0) break;
  }
  const all = rows.map((r) => ({
    name: r.name,
    bucket: bucket(r),
    link: r.html_url,
    workflow: r.workflow ?? '',
  }));
  out(all.map((row) => pick(row, fieldList())));
  // Like the real gh: exit 8 while a check is not finished green.
  process.exitCode = all.some((r) => r.bucket === 'fail' || r.bucket === 'pending') ? 8 : 0;
}

async function runList() {
  const query = new URLSearchParams();
  if (flag('--branch') !== undefined) query.set('branch', flag('--branch'));
  if (flag('--commit') !== undefined) query.set('head_sha', flag('--commit'));
  const answer = await json(repoPath(`actions/runs?${query}`));
  const limit = Number(flag('--limit') ?? 20);
  out(
    answer.workflow_runs
      .slice(0, limit)
      .map((r) => pick({ ...r, databaseId: r.id, workflowName: r.name }, fieldList())),
  );
}

async function runView() {
  const jobId = flag('--job');
  if (jobId !== undefined) {
    process.stdout.write(await call('GET', repoPath(`actions/jobs/${jobId}/logs`)));
    return;
  }
  const id = args[2];
  const run = await json(repoPath(`actions/runs/${id}`));
  if (has('--log-failed')) {
    for (const job of run.jobs.filter((j) => j.conclusion === 'failure')) {
      const log = await call('GET', repoPath(`actions/jobs/${job.id}/logs`));
      process.stdout.write(
        log
          .split('\n')
          .map((line) => `${job.name}\t${line}`)
          .join('\n'),
      );
    }
    return;
  }
  const jobs = run.jobs.map((j) => ({
    ...j,
    databaseId: j.id,
    url: `https://example.invalid/job/${j.id}`,
  }));
  out(pick({ ...run, databaseId: run.id, workflowName: run.name, jobs }, fieldList()));
}

// Only the expressions the product uses are understood; any other `--jq` prints the raw JSON.
function applyJq(expression, text) {
  const data = JSON.parse(text);
  if (expression === '.object.sha') return data.object.sha;
  if (expression.startsWith('{total: .total_count, runs:')) {
    const runs = data.check_runs.map((r) => ({
      name: r.name,
      status: r.status,
      conclusion: r.conclusion,
      html_url: r.html_url,
    }));
    return JSON.stringify({ total: data.total_count, runs });
  }
  if (expression.startsWith('{total: .total_count, statuses:')) {
    const statuses = data.statuses.map((s) => ({
      context: s.context,
      state: s.state,
      target_url: s.target_url,
    }));
    return JSON.stringify({ total: data.total_count, statuses });
  }
  return text;
}

async function apiCommand() {
  const rest = args.slice(1);
  const path = rest.find(
    (a, i) => !a.startsWith('-') && rest[i - 1] !== '--method' && rest[i - 1] !== '--jq',
  );
  const method = flag('--method') ?? 'GET';
  const text = await call(method, path ?? '');
  const jq = flag('--jq');
  process.stdout.write(`${jq === undefined ? text : applyJq(jq, text)}\n`);
}

async function main() {
  const [group, action] = args;
  const number = args[2];
  if (group === 'auth' && action === 'status') return;
  if (group === 'api') return apiCommand();
  if (group === 'run' && action === 'list') return runList();
  if (group === 'run' && action === 'view') return runView();
  if (group === 'pr' && action === 'checks') return prChecks(number);
  if (group === 'pr' && action === 'view') {
    out(pick(prView(await json(repoPath(`pulls/${number}`))), fieldList()));
  } else if (group === 'pr' && action === 'list') {
    const pulls = await json(repoPath('pulls'));
    out(pulls.filter((p) => p.state === 'open').map((p) => pick(prView(p), fieldList())));
  } else if (group === 'pr' && action === 'diff') {
    process.stdout.write(
      await call('GET', repoPath(`pulls/${number}`), undefined, 'application/vnd.github.diff'),
    );
  } else if (group === 'pr' && action === 'review') {
    const event = has('--approve')
      ? 'APPROVE'
      : has('--request-changes')
        ? 'REQUEST_CHANGES'
        : 'COMMENT';
    await call('POST', repoPath(`pulls/${number}/reviews`), { event, body: flag('--body') ?? '' });
  } else if (group === 'pr' && action === 'comment') {
    await call('POST', repoPath(`issues/${number}/comments`), { body: flag('--body') ?? '' });
  } else if (group === 'pr' && action === 'merge') {
    // The flags are recorded so a test can prove --admin, --auto and --delete-branch were never used.
    await call('PUT', repoPath(`pulls/${number}/merge`), { flags: args.slice(3) });
  } else {
    fail(`unknown command: ${args.join(' ')}`);
  }
}

main().catch((error) => {
  if (error instanceof HttpFailure) fail(`gh: ${error.message} (HTTP ${error.status})`);
  fail(`gh: ${error instanceof Error ? error.message : 'failed'}`);
});
