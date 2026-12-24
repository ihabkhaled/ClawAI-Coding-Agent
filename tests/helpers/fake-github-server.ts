import { createServer } from 'node:http';

import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

/** How the fake answers every request until the mode is switched again. */
export type FakeGithubMode =
  'ok' | 'rate-limit' | 'forbidden' | 'not-found' | 'server-error' | 'slow';

export interface FakeCheckRun {
  name: string;
  status: 'queued' | 'in_progress' | 'completed';
  conclusion: string | null;
  html_url: string;
  /** The workflow the check belongs to (what `gh pr checks` prints as `workflow`). */
  workflow?: string;
}

export interface FakeCommitStatus {
  context: string;
  state: 'success' | 'failure' | 'pending' | 'error';
  target_url: string;
}

export interface FakePullRequest {
  number: number;
  title: string;
  body: string;
  state: 'open' | 'closed' | 'merged';
  isDraft: boolean;
  author: string;
  baseRefName: string;
  headRefName: string;
  headRefOid: string;
  isCrossRepository: boolean;
  mergeable: 'MERGEABLE' | 'CONFLICTING' | 'UNKNOWN';
  mergeStateStatus: string;
  reviewDecision: string;
  files: { path: string; additions: number; deletions: number; patch: string }[];
  diff: string;
  comments: { author: string; body: string }[];
  reviews: { author: string; state: string; body: string }[];
}

export interface FakeJob {
  id: number;
  name: string;
  status: string;
  conclusion: string | null;
  steps: { name: string; status: string; conclusion: string | null; number: number }[];
}

export interface FakeRun {
  id: number;
  name: string;
  displayTitle: string;
  status: string;
  conclusion: string | null;
  headBranch: string;
  headSha: string;
  event: string;
  createdAt: string;
  jobs: FakeJob[];
}

export interface FakeRequest {
  method: string;
  path: string;
  /** The Authorization header as sent; the fake never checks it. */
  auth: string | undefined;
}

export interface FakeGithubState {
  owner: string;
  repo: string;
  pulls: Map<number, FakePullRequest>;
  checkRuns: Map<string, FakeCheckRun[]>;
  statuses: Map<string, FakeCommitStatus[]>;
  refs: Map<string, string>;
  runs: FakeRun[];
  /** Failed-step log text by job id. */
  jobLogs: Map<number, string>;
  requests: FakeRequest[];
  /** Every body posted to a review, comment or merge route. */
  posted: { method: string; path: string; body: Record<string, unknown> }[];
}

export interface FakeGithubServer {
  readonly url: string;
  readonly state: FakeGithubState;
  setMode(mode: FakeGithubMode, slowMs?: number): void;
  dispose(): Promise<void>;
}

function send(response: ServerResponse, status: number, body: unknown, headers = {}): void {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  response.writeHead(status, { 'content-type': 'application/json', ...headers });
  response.end(text);
}

function readBody(request: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('end', () => {
      try {
        const parsed: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
        resolve(typeof parsed === 'object' && parsed !== null ? { ...parsed } : {});
      } catch {
        resolve({});
      }
    });
  });
}

function restPull(state: FakeGithubState, pull: FakePullRequest): Record<string, unknown> {
  const full = `${state.owner}/${state.repo}`;
  return {
    ...pull,
    state: pull.state === 'merged' ? 'closed' : pull.state,
    merged: pull.state === 'merged',
    user: { login: pull.author },
    base: { ref: pull.baseRefName },
    head: {
      ref: pull.headRefName,
      sha: pull.headRefOid,
      repo: { full_name: pull.isCrossRepository ? `forked-owner/${state.repo}` : full },
    },
    html_url: `https://example.invalid/${full}/pull/${String(pull.number)}`,
  };
}

interface Answer {
  status: number;
  body: unknown;
}
const NOT_FOUND: Answer = { status: 404, body: { message: 'Not Found' } };

/** Reads of one pull request: its files, reviews, comments, diff or REST shape. */
function pullRead(
  state: FakeGithubState,
  pull: FakePullRequest,
  sub: string | undefined,
  accept: string,
): Answer {
  if (sub === 'files') return { status: 200, body: pull.files };
  if (sub === 'reviews') return { status: 200, body: pull.reviews };
  if (sub === 'comments') return { status: 200, body: pull.comments };
  if (sub !== undefined) return NOT_FOUND;
  return { status: 200, body: accept.includes('diff') ? pull.diff : restPull(state, pull) };
}

/** Writes to one pull request: a review, a comment or a merge (recorded with its body). */
function pullWrite(
  state: FakeGithubState,
  pull: FakePullRequest,
  request: { method: string; path: string; sub: string | undefined; body: Record<string, unknown> },
): Answer {
  const { method, path, sub, body } = request;
  state.posted.push({ method, path, body });
  if (method === 'PUT' && sub === 'merge') {
    pull.state = 'merged';
    return { status: 200, body: { merged: true } };
  }
  return { status: 201, body: { id: state.posted.length } };
}

function isPullWrite(method: string, sub: string | undefined): boolean {
  if (method === 'POST') return sub === 'reviews' || sub === 'comments';
  return method === 'PUT' && sub === 'merge';
}

/** Routes that need the repository state; answers undefined for a path it does not know. */
function route(
  state: FakeGithubState,
  request: {
    method: string;
    path: string;
    query: URLSearchParams;
    accept: string;
    body: Record<string, unknown>;
  },
): Answer | undefined {
  const { method, path, query, accept, body } = request;
  const base = `/repos/${state.owner}/${state.repo}`;
  if (!path.startsWith(`${base}/`)) return undefined;
  const parts = path.slice(base.length + 1).split('/');
  const [kind, id, sub, extra] = parts;
  if (kind === 'commits' && id !== undefined) return commitRoute(state, id, sub, query);
  if (kind === 'actions') return actionsRoute(state, id, sub, extra, query);
  if (kind === 'git' && id === 'ref' && sub === 'heads') {
    const sha = state.refs.get(parts.slice(3).join('/'));
    return sha === undefined ? NOT_FOUND : { status: 200, body: { object: { sha } } };
  }
  if (kind !== 'pulls' && kind !== 'issues') return NOT_FOUND;
  return pullRoute(state, { method, path, kind, id, sub, accept, body });
}

function pullRoute(
  state: FakeGithubState,
  request: {
    method: string;
    path: string;
    kind: string;
    id: string | undefined;
    sub: string | undefined;
    accept: string;
    body: Record<string, unknown>;
  },
): Answer {
  const { method, path, kind, id, sub, accept, body } = request;
  if (id === undefined) {
    const all = [...state.pulls.values()].map((p) => restPull(state, p));
    return method === 'GET' && kind === 'pulls' ? { status: 200, body: all } : NOT_FOUND;
  }
  const pull = state.pulls.get(Number(id));
  if (pull === undefined) return NOT_FOUND;
  if (method === 'GET') return pullRead(state, pull, sub, accept);
  return isPullWrite(method, sub) ? pullWrite(state, pull, { method, path, sub, body }) : NOT_FOUND;
}

function commitRoute(
  state: FakeGithubState,
  sha: string,
  sub: string | undefined,
  query: URLSearchParams,
): { status: number; body: unknown } {
  if (sub === 'check-runs') {
    const all = state.checkRuns.get(sha) ?? [];
    const size = Number(query.get('per_page') ?? 30);
    const page = Number(query.get('page') ?? 1);
    const slice = all.slice((page - 1) * size, page * size);
    return { status: 200, body: { total_count: all.length, check_runs: slice } };
  }
  const all = state.statuses.get(sha) ?? [];
  return { status: 200, body: { total_count: all.length, state: 'pending', statuses: all } };
}

function actionsRoute(
  state: FakeGithubState,
  first: string | undefined,
  second: string | undefined,
  third: string | undefined,
  query: URLSearchParams,
): { status: number; body: unknown } {
  if (first === 'runs' && second === undefined) {
    const branch = query.get('branch');
    const commit = query.get('head_sha');
    const runs = state.runs.filter(
      (r) =>
        (branch === null || r.headBranch === branch) && (commit === null || r.headSha === commit),
    );
    return { status: 200, body: { total_count: runs.length, workflow_runs: runs } };
  }
  if (first === 'runs') {
    const run = state.runs.find((r) => r.id === Number(second));
    return run === undefined
      ? { status: 404, body: { message: 'Not Found' } }
      : { status: 200, body: run };
  }
  if (first === 'jobs' && third === 'logs') {
    const log = state.jobLogs.get(Number(second));
    return log === undefined
      ? { status: 404, body: { message: 'Not Found' } }
      : { status: 200, body: log };
  }
  return { status: 404, body: { message: 'Not Found' } };
}

const MODE_ANSWERS: Partial<Record<FakeGithubMode, { status: number; message: string }>> = {
  forbidden: { status: 403, message: 'Resource not accessible by integration' },
  'not-found': { status: 404, message: 'Not Found' },
  'server-error': { status: 502, message: 'Bad Gateway' },
};

/** A local stand-in for the GitHub REST API: one repository, in memory, no real credential. */
export async function startFakeGithubServer(
  owner = 'fake-owner',
  repo = 'fake-repo',
): Promise<FakeGithubServer> {
  const state: FakeGithubState = {
    owner,
    repo,
    pulls: new Map(),
    checkRuns: new Map(),
    statuses: new Map(),
    refs: new Map(),
    runs: [],
    jobLogs: new Map(),
    requests: [],
    posted: [],
  };
  let mode: FakeGithubMode = 'ok';
  let slowMs = 0;
  const pending = new Set<NodeJS.Timeout>();

  async function handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const url = new URL(request.url ?? '/', 'http://127.0.0.1');
    const method = request.method ?? 'GET';
    state.requests.push({
      method,
      path: `${url.pathname}${url.search}`,
      auth: request.headers.authorization,
    });
    const body = await readBody(request);
    if (mode === 'rate-limit') {
      send(response, 403, { message: 'API rate limit exceeded' }, { 'x-ratelimit-remaining': '0' });
      return;
    }
    const failure = MODE_ANSWERS[mode];
    if (failure !== undefined) {
      send(response, failure.status, { message: failure.message });
      return;
    }
    const answer = route(state, {
      method,
      path: url.pathname,
      query: url.searchParams,
      accept: request.headers.accept ?? '',
      body,
    });
    const out = answer ?? { status: 404, body: { message: 'Not Found' } };
    send(response, out.status, out.body);
  }

  const server: Server = createServer((request, response) => {
    const run = (): void => {
      void handle(request, response);
    };
    if (mode !== 'slow') {
      run();
      return;
    }
    const timer = setTimeout(() => {
      pending.delete(timer);
      run();
    }, slowMs);
    pending.add(timer);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as AddressInfo).port;
  return {
    url: `http://127.0.0.1:${String(port)}`,
    state,
    setMode: (next, ms = 0) => {
      mode = next;
      slowMs = ms;
    },
    dispose: () => {
      for (const timer of pending) clearTimeout(timer);
      server.closeAllConnections();
      return new Promise<void>((resolve) => {
        server.close(() => {
          resolve();
        });
      });
    },
  };
}
