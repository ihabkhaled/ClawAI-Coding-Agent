// Helpers for the local command-line proof. Everything binds 127.0.0.1 and port 0.
import process from 'node:process';
import { clearTimeout, setTimeout } from 'node:timers';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { createServer, connect } from 'node:net';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

export function say(line) {
  process.stdout.write(`${line}\n`);
}

export function check(condition, message) {
  if (!condition) throw new Error(message);
}

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** A scratch directory with a workspace, a state directory and a home inside. */
export async function scratch(name) {
  const base = await mkdtemp(path.join(tmpdir(), `claw-local-${name}-`));
  const dirs = {
    base,
    workspace: path.join(base, 'ws'),
    state: path.join(base, 'state'),
    home: path.join(base, 'home'),
  };
  for (const dir of [dirs.workspace, dirs.state, path.join(dirs.home, '.clawai')])
    await mkdir(dir, { recursive: true });
  return {
    ...dirs,
    remove: () => rm(base, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }),
  };
}

export async function writeText(file, text) {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, text);
}

/** The environment of one command-line run: its own state and home, the fake server, a fake token. */
export function cliEnv(fake, dirs, extra = {}) {
  return {
    ...process.env,
    CLAW_BACKEND_URL: fake.url,
    CLAW_TOKEN: fake.token,
    CLAW_STATE_DIR: dirs.state,
    HOME: dirs.home,
    USERPROFILE: dirs.home,
    CLAW_EMAIL: '',
    CLAW_PASSWORD: '',
    ...extra,
  };
}

const cliPath = () => process.env.CLAW_CLI ?? path.join(ROOT, 'dist', 'headless.mjs');

/** Runs the real built command line to its end; kills it at the timeout. */
export function runCli({ args, cwd, env, input, timeoutMs = 120_000 }) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [cliPath(), ...args], {
      cwd,
      env,
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    const timer = setTimeout(() => child.kill(), timeoutMs);
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr, events: jsonLines(stdout), json: jsonLines(stdout).at(-1) });
    });
    child.stdin.end(input ?? '');
  });
}

export function jsonLines(text) {
  return text.split('\n').flatMap((line) => {
    try {
      return [JSON.parse(line)];
    } catch {
      return [];
    }
  });
}

/** Runs the command line on a pseudo terminal (no window); `drive(term)` types and reads. */
export async function runOnTerminal({ args, cwd, env, drive, timeoutMs = 120_000 }) {
  const pty = createRequire(import.meta.url)(path.join(ROOT, 'node_modules', 'node-pty'));
  const child = pty.spawn(process.execPath, [cliPath(), ...args], {
    cwd,
    env,
    cols: 120,
    rows: 30,
    name: 'xterm',
  });
  let output = '';
  const waiters = [];
  child.onData((data) => {
    output += data;
    waiters.forEach((fn) => fn());
  });
  let over = false;
  const exited = new Promise((resolve) =>
    child.onExit((event) => {
      over = true;
      resolve(event.exitCode);
    }),
  );
  const term = {
    output: () => output,
    type: async (text) => {
      await new Promise((resolve) => setTimeout(resolve, 300));
      child.write(`${text}\r`);
    },
    /** Waits until the output holds `needle` after `from`; returns the new length. */
    async waitFor(needle, from = 0, ms = 60_000) {
      const end = Date.now() + ms;
      while (!output.slice(from).includes(needle)) {
        if (Date.now() > end)
          throw new Error(`terminal never showed: ${needle}; screen: ${plain(output).slice(-300)}`);
        await new Promise((resolve) => {
          waiters.push(resolve);
          setTimeout(resolve, 100);
        });
      }
      return output.length;
    },
    end: () => child.write('\u0004'),
  };
  const timer = setTimeout(() => {
    if (!over) child.kill();
  }, timeoutMs);
  try {
    await drive(term);
    return { code: await exited, output };
  } finally {
    clearTimeout(timer);
    if (!over) child.kill();
  }
}

/**
 * A TCP proxy to `target` on 127.0.0.1. stop() destroys every open socket and
 * closes the listener; start() listens again on the SAME port.
 */
export function startTcpProxy({ target, port = 0 }) {
  const sockets = new Set();
  let server;
  let bound = port;
  const listen = () =>
    new Promise((resolve, reject) => {
      server = createServer((client) => {
        const upstream = connect(target, '127.0.0.1');
        for (const socket of [client, upstream]) {
          sockets.add(socket);
          socket.on('close', () => sockets.delete(socket));
          socket.on('error', () => socket.destroy());
        }
        client.pipe(upstream);
        upstream.pipe(client);
      });
      server.once('error', reject);
      server.listen(bound, '127.0.0.1', () => {
        bound = server.address().port;
        resolve();
      });
    });
  return listen().then(() => ({
    get port() {
      return bound;
    },
    stop: () =>
      new Promise((resolve) => {
        sockets.forEach((socket) => socket.destroy());
        server.close(() => resolve());
      }),
    start: listen,
  }));
}

export async function waitUntil(test, ms = 30_000, label = 'condition') {
  const end = Date.now() + ms;
  while (!test()) {
    if (Date.now() > end) throw new Error(`timed out waiting for ${label}`);
    await sleep(50);
  }
}

/** One scenario's world: a scratch directory and a fake server running `script`. */
export async function setup(name, script, options = {}) {
  const { startFake } = await import('./fake-clawai.mjs');
  const dirs = await scratch(name);
  const fake = await startFake({ script, ...options });
  const env = (extra) => cliEnv(fake, dirs, extra);
  return {
    fake,
    dirs,
    env,
    close: async () => {
      await fake.close();
      await dirs.remove();
    },
  };
}

/** Terminal output without its escape sequences, white space folded, for messages. */
export function plain(text) {
  let out = '';
  let at = 0;
  while (at < text.length) {
    if (text.charCodeAt(at) !== 27) {
      out += text[at];
      at += 1;
      continue;
    }
    at += 1;
    const kind = text[at];
    at += 1;
    if (kind === ']') while (at < text.length && text.charCodeAt(at) !== 7) at += 1;
    else if (kind === '[') while (at < text.length && !/[A-Za-z]/u.test(text[at])) at += 1;
    at += 1;
  }
  return out.replace(/\s+/gu, ' ');
}
