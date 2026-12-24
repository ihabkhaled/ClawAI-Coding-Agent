// A scripted fake ClawAI server on 127.0.0.1 for the local command-line proof.
import { Buffer } from 'node:buffer';
import { setTimeout } from 'node:timers';
import { URL } from 'node:url';
// It speaks the runtime routes the built command line uses and nothing else; no
// request ever leaves this machine. A scenario gives it a `script(run)` that
// returns the steps of each run:
//   { text }                         a model answer fragment
//   { tool: { toolName, operation, arguments } }   a tool request; the stream waits for its result
//   { usage: { inputTokens, outputTokens, cachedPromptTokens, cacheCreationPromptTokens } }
//   { hold: 'name' }                 the stream stops here until release('name')
import { createServer } from 'node:http';

const frame = (event) => `data: ${JSON.stringify(event)}\n\n`;
const windowOf = (used) => ({
  used,
  limit: 1_000_000,
  remaining: 1_000_000 - used,
  periodKey: 'p',
});

async function readJson(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  const text = Buffer.concat(chunks).toString('utf8');
  return text.length === 0 ? undefined : JSON.parse(text);
}

function reply(response, status, body, headers = {}) {
  response.writeHead(status, { 'Content-Type': 'application/json', ...headers });
  response.end(JSON.stringify(body));
}

/** Turns one run's steps into numbered events; a tool or hold event carries what the stream waits for. */
function eventsOf(steps) {
  const events = [];
  const add = (event) => events.push({ ...event, sequence: events.length + 1 });
  steps.forEach((step, index) => {
    if (step.text !== undefined) add({ type: 'model.delta', payload: { text: step.text } });
    if (step.usage !== undefined) add({ type: 'model.usage', payload: { ...step.usage } });
    if (step.hold !== undefined) add({ type: 'x.hold', hold: step.hold });
    if (step.tool !== undefined) {
      const invocationId = `inv-${String(index + 1)}`;
      add({
        type: 'tool.requested',
        wait: invocationId,
        payload: {
          invocationId,
          toolName: step.tool.toolName,
          operation: step.tool.operation,
          invocation: { arguments: step.tool.arguments ?? {} },
        },
      });
    }
  });
  add({ type: 'run.completed' });
  return events;
}

export async function startFake({ script, limited = () => false, token = 'local-test-token' }) {
  const runs = [];
  const requests = [];
  const threads = [];
  const meter = { tokens: 0 };
  const released = new Set();
  const waiting = new Set();
  const wakers = new Set();
  const wake = () => [...wakers].forEach((fn) => fn());
  const until = async (ready, closed) => {
    while (!ready() && !closed())
      await new Promise((resolve) => {
        wakers.add(resolve);
        setTimeout(resolve, 200);
      });
  };

  async function stream(response, run, after) {
    response.writeHead(200, { 'Content-Type': 'text/event-stream' });
    let gone = false;
    response.on('close', () => {
      gone = true;
      wake();
    });
    for (const event of run.events) {
      if (gone) return;
      if (event.sequence <= after) continue;
      if (event.hold !== undefined) {
        waiting.add(event.hold);
        await until(
          () => released.has(event.hold),
          () => gone,
        );
        if (gone) return;
        continue;
      }
      const { wait } = event;
      const wire = { type: event.type, sequence: event.sequence, payload: event.payload };
      if (event.type === 'model.usage') {
        run.usage.push(event.payload);
        meter.tokens += (event.payload.inputTokens ?? 0) + (event.payload.outputTokens ?? 0);
      }
      response.write(frame(wire));
      if (wait !== undefined)
        await until(
          () => run.results.has(wait),
          () => gone,
        );
    }
    if (!gone) {
      run.done = true;
      response.end();
    }
  }

  const server = createServer((request, response) => {
    void handle(request, response).catch(() => response.destroy());
  });

  async function handle(request, response) {
    const url = new URL(request.url ?? '/', 'http://fake');
    const body = await readJson(request);
    const path = url.pathname.replace(/^\/api\/v1/u, '');
    requests.push({
      method: request.method,
      path,
      query: url.search,
      body,
      auth: request.headers.authorization,
    });
    if (request.headers.authorization !== `Bearer ${token}`)
      return reply(response, 401, { message: 'Unauthorized' });
    if (path === '/chat-threads' && request.method === 'POST') {
      threads.push({ id: `thread-${String(threads.length + 1)}`, body });
      return reply(response, 201, { id: threads.at(-1).id });
    }
    if (path.startsWith('/chat-threads/')) return reply(response, 200, { id: 'x' });
    if (path === '/chat-messages/runtime/runs') return startRun(response, body);
    if (path.endsWith('/results')) {
      const id = decodeURIComponent(path.split('/').at(-2) ?? '');
      const run = runs.find((candidate) => candidate.runId === id);
      run?.results.set(body.result.invocationId, body.result);
      wake();
      return reply(response, 202, { accepted: true });
    }
    if (path.startsWith('/chat-messages/stream/')) {
      const run = runs.findLast(
        (candidate) => candidate.threadId === decodeURIComponent(path.split('/').at(-1)),
      );
      if (run === undefined) return reply(response, 404, {});
      return stream(response, run, Number(url.searchParams.get('after') ?? 0));
    }
    if (path === '/auth/me/usage') {
      const used = meter.tokens;
      return reply(response, 200, {
        day: windowOf(used),
        week: windowOf(used),
        month: windowOf(used),
        features: [],
      });
    }
    if (path === '/credit/me') return reply(response, 404, { message: 'no wallet' });
    if (path === '/presence/heartbeat' || path === '/auth/logout') return reply(response, 204, {});
    return reply(response, 404, { message: 'unknown route' });
  }

  function startRun(response, body) {
    if (limited(body))
      return reply(response, 429, { message: 'Too many requests' }, { 'Retry-After': '1' });
    const run = {
      runId: `run-${String(runs.length + 1)}`,
      threadId: body.threadId,
      body,
      results: new Map(),
      usage: [],
    };
    const toolNames = (body.toolDefinitions ?? []).map((tool) => tool.name ?? tool.toolName);
    run.events = eventsOf(
      script({
        n: runs.length + 1,
        prompt: body.prompt,
        model: body.model,
        provider: body.provider,
        threadId: body.threadId,
        toolNames,
      }),
    );
    runs.push(run);
    return reply(response, 202, { runId: run.runId, generation: 'gen-1' });
  }

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return {
    port,
    token,
    url: `http://127.0.0.1:${String(port)}/api/v1`,
    runs,
    requests,
    threads,
    meter,
    isWaiting: (name) => waiting.has(name),
    release: (name) => {
      released.add(name);
      wake();
    },
    close: async () => {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}
