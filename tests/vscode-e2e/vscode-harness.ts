import { execFileSync, spawn, spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
  mkdirSync,
} from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { env } from 'node:process';

import { downloadAndUnzipVSCode } from '@vscode/test-electron';
import { chromium } from 'playwright';

import { assertNoDesktopWindow } from '../../scripts/desktop-window-guard.mjs';

import { completeSignIn } from './fake-backend';
import { launchArguments } from './vscode-harness.constants';

import type { FakeBackend } from './fake-backend';
import type { ChildProcess } from 'node:child_process';
import type { Browser, Frame, Page } from 'playwright';

/**
 * Launches the real VS Code with the real packaged extension.
 *
 * Every other browser lane in this repository drives a fixture page that
 * imitates the webview. That proves the markup behaves and says nothing about
 * the extension: a command that is never registered, a view whose provider
 * throws on activation, or a webview that fails its own CSP all look identical
 * to a passing fixture.
 *
 * This launches the editor as a user would, with the VSIX installed into a
 * throwaway profile, and asks the running instance questions. It is slower and
 * it is the only lane that can answer them.
 */
export interface VscodeSession {
  readonly browser: Browser;
  readonly process: ChildProcess;
  readonly window: Page;
  readonly workspace: string;
  /** What the editor printed, so a dead window can explain itself. */
  readonly diagnostics: () => string;
  /** Adds a timed line to `diagnostics`, so a failure shows the steps that led to it. */
  readonly note: (line: string) => void;
  /**
   * The workbench window again, after a reload replaced it.
   *
   * A reload destroys the page a test is holding without the editor exiting, so
   * "the page closed" means "look again", not "it died". Re-acquiring keeps a
   * suite running across a reload instead of reporting every later step as a
   * casualty of the first.
   */
  readonly reacquire: () => Promise<Page>;
  readonly close: () => Promise<void>;
}

/**
 * An isolated VS Code build, downloaded once and cached.
 *
 * Not the editor already on the machine. Launching an installed VS Code while
 * one is running hands the arguments to the existing instance and exits, so the
 * debugging port never opens and every flag is silently dropped — the launch
 * appears to succeed and nothing is under test. A separate build has no running
 * instance to defer to.
 */
export async function vscodeExecutable(): Promise<string> {
  const configured = env.CLAW_VSCODE_PATH;
  if (configured !== undefined && existsSync(configured)) return configured;
  return downloadAndUnzipVSCode('stable');
}

/**
 * Installs the packaged VSIX into a disposable extensions directory.
 *
 * The artifact is installed rather than the source tree pointed at, because the
 * question this lane exists to answer is whether what ships works — and the two
 * differ in exactly the ways that bite: what `.vscodeignore` dropped, and
 * whether `dist/` was rebuilt.
 */
export async function installExtension(vsix: string, extensionsDirectory: string): Promise<void> {
  // Not `shell: true`: the CLI lives under "Microsoft VS Code", and a shell
  // splits that path at the space before anything else can go wrong. The .cmd
  // wrapper is what Windows needs, and execFileSync quotes it correctly when no
  // shell is involved.
  const directory = path.dirname(await vscodeExecutable());
  const candidates = [path.join(directory, 'bin', 'code.cmd'), path.join(directory, 'bin', 'code')];
  const cli = candidates.find((candidate) => existsSync(candidate));
  if (cli === undefined) throw new Error(`No VS Code CLI beside ${directory}`);
  const cliArguments = ['--extensions-dir', extensionsDirectory, '--install-extension', vsix];

  // Node refuses to spawn a .cmd without a shell, and a shell splits the path
  // at the space in "Microsoft VS Code". Naming the interpreter avoids both:
  // cmd.exe receives the script as one argument and quotes it itself.
  if (cli.endsWith('.cmd')) {
    // cmd.exe keeps the outer pair of quotes and strips nothing else, so the
    // whole command is handed over pre-quoted and Node is told not to re-quote
    // it. Anything less loses the space in "Microsoft VS Code".
    const quoted = [cli, ...cliArguments].map((part) => `"${part}"`).join(' ');
    const finished = spawnSync(env.ComSpec ?? 'cmd.exe', [`/d /s /c "${quoted}"`], {
      stdio: 'pipe',
      windowsVerbatimArguments: true,
      env: editorEnvironment(),
    });
    if (finished.status !== 0) {
      throw new Error(`Installing the VSIX failed: ${String(finished.stderr)}`);
    }
    return;
  }
  execFileSync(cli, cliArguments, { stdio: 'pipe', env: editorEnvironment() });
}

/**
 * The environment an editor must be launched with.
 *
 * `ELECTRON_RUN_AS_NODE` is set by any process that is itself an Electron app
 * running Node — an agent host, a terminal inside VS Code — and it is inherited.
 * With it set, `Code.exe` starts as a bare Node process: it prints Node's
 * version, rejects every VS Code flag as a bad option, and never opens a
 * window. The launch appears to work and nothing is under test, which is the
 * worst way for a harness to fail.
 */
function editorEnvironment(browserStubDirectory?: string): NodeJS.ProcessEnv {
  const inherited = { ...env };
  delete inherited.ELECTRON_RUN_AS_NODE;
  if (browserStubDirectory !== undefined) {
    inherited.PATH = `${browserStubDirectory}${path.delimiter}${inherited.PATH ?? ''}`;
  }
  return inherited;
}

/**
 * A directory holding an `xdg-open` that does nothing, for the sign-in test.
 *
 * Connecting makes the editor open the authorization page in a browser, and a
 * container has none: the open then fails and the extension abandons the sign-in
 * before the test can send the callback. The stub makes "open the browser" succeed
 * without opening anything, and nothing real is reached (Linux container only).
 */
function stubBrowserDirectory(): string {
  const directory = mkdtempSync(path.join(tmpdir(), 'claw-e2e-browser-'));
  const script = path.join(directory, 'xdg-open');
  writeFileSync(script, '#!/bin/sh\nexit 0\n', 'utf8');
  chmodSync(script, 0o755);
  return directory;
}

/** A scratch project with enough in it for the agent to have something to read. */
export function seedWorkspace(): string {
  const workspace = mkdtempSync(path.join(tmpdir(), 'claw-e2e-ws-'));
  mkdirSync(path.join(workspace, 'src'), { recursive: true });
  writeFileSync(
    path.join(workspace, 'README.md'),
    '# Fixture project\n\nA scratch project used by the VS Code end-to-end lane.\n',
    'utf8',
  );
  writeFileSync(
    path.join(workspace, 'src', 'app.ts'),
    'export function add(left: number, right: number): number {\n  return left + right;\n}\n',
    'utf8',
  );
  return workspace;
}

export async function launchVscode(options: {
  readonly extensionsDirectory: string;
  readonly workspace: string;
  /** User settings written before the editor starts, e.g. a backend address. */
  readonly settings?: Readonly<Record<string, unknown>>;
  /** Puts a do-nothing `xdg-open` first on PATH so "open the browser" succeeds (see `stubBrowserDirectory`). */
  readonly stubBrowser?: boolean;
}): Promise<VscodeSession> {
  assertNoDesktopWindow('real-editor lane');
  const userData = mkdtempSync(path.join(tmpdir(), 'claw-e2e-user-'));
  if (options.settings !== undefined) {
    mkdirSync(path.join(userData, 'User'), { recursive: true });
    writeFileSync(
      path.join(userData, 'User', 'settings.json'),
      JSON.stringify(options.settings, null, 2),
    );
  }
  const port = await freePort();

  // Playwright's Electron launcher cannot bootstrap VS Code: it expects to own
  // the main process, and a packaged editor already does. Opening a debugging
  // port and attaching over CDP drives the same window without that fight, and
  // is how VS Code itself is automated.
  const child = spawn(
    await vscodeExecutable(),
    [
      ...launchArguments(env),
      `--remote-debugging-port=${String(port)}`,
      `--extensions-dir=${options.extensionsDirectory}`,
      `--user-data-dir=${userData}`,
      options.workspace,
    ],
    {
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: false,
      env: editorEnvironment(options.stubBrowser === true ? stubBrowserDirectory() : undefined),
    },
  );

  // Kept so a window that dies can say why. Without this the harness reports
  // "the page closed" and the editor's own explanation is thrown away.
  const diagnostics: string[] = [];
  child.stderr.on('data', (chunk: Buffer) => {
    diagnostics.push(chunk.toString('utf8'));
    if (diagnostics.length > 200) diagnostics.shift();
  });
  child.on('exit', (code, signal) => {
    diagnostics.push(`EDITOR EXITED code=${String(code)} signal=${String(signal)}`);
  });

  const browser = await connectWhenReady(port);
  const window = await workbenchPage(browser);
  // What happened to the window and its frames, with a time, so a dead page can say when and why.
  const started = Date.now();
  const note = (line: string): void => {
    diagnostics.push(`[+${String(Date.now() - started)}ms] ${line}\n`);
  };
  window.on('close', () => {
    note('PAGE CLOSED');
  });
  window.on('crash', () => {
    note('PAGE CRASHED');
  });
  window.on('framedetached', (frame) => {
    if (frame.url().includes('vscode-webview'))
      note(`webview frame detached ${frame.url().slice(0, 60)}`);
  });
  window.on('frameattached', (frame) => {
    note(`frame attached ${frame.url().slice(0, 60)}`);
  });

  return {
    browser,
    process: child,
    window,
    workspace: options.workspace,
    diagnostics: () => diagnostics.join('').slice(-6_000),
    note,
    reacquire: () => workbenchPage(browser),
    close: async () => {
      await browser.close().catch(() => undefined);
      // Waited for, not just signalled. Returning while the editor is still
      // shutting down lets the next launch reuse its port and attach to a
      // process that is about to disappear.
      const exited = new Promise<void>((resolve) => {
        if (child.exitCode !== null) {
          resolve();
          return;
        }
        child.once('exit', () => {
          resolve();
        });
        setTimeout(resolve, 15_000);
      });
      child.kill();
      await exited;
      // The editor holds its profile open for a moment after the process is
      // signalled, so deleting immediately fails on Windows and turns a passing
      // suite red during teardown. The directory is disposable either way.
      try {
        rmSync(userData, { force: true, recursive: true });
      } catch {
        // A leftover temp profile is not a test failure.
      }
    },
  };
}

/**
 * A port nothing is listening on right now.
 *
 * Picking at random and hoping was enough until editors were launched back to
 * back: a relaunch could reuse the port of an editor that had not finished
 * exiting, attach to it, and then watch that window vanish. The failure looked
 * like the extension replacing its own window, several commands later and in a
 * different test.
 */
async function freePort(): Promise<number> {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const candidate = 9_000 + Math.floor(Math.random() * 1_000);
    const free = await new Promise<boolean>((resolve) => {
      const probe = createServer();
      probe.once('error', () => {
        resolve(false);
      });
      probe.once('listening', () => {
        probe.close(() => {
          resolve(true);
        });
      });
      probe.listen(candidate, '127.0.0.1');
    });
    if (free) return candidate;
  }
  throw new Error('No free debugging port found');
}

/**
 * Waits for the debugging port to answer, rather than sleeping a fixed amount.
 *
 * A cold editor start varies by tens of seconds between a warm and a cold disk
 * cache, so a fixed wait is either flaky or slow. Retrying the connection is
 * neither.
 */
async function connectWhenReady(port: number): Promise<Browser> {
  const deadline = Date.now() + 120_000;
  let lastError: unknown;
  while (Date.now() < deadline) {
    try {
      return await chromium.connectOverCDP(`http://127.0.0.1:${String(port)}`);
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 1_000));
    }
  }
  throw new Error(`VS Code never opened a debugging port: ${String(lastError)}`);
}

/**
 * The workbench window, not whatever page answered first.
 *
 * An editor start exposes several targets — shared process, extension host,
 * issue reporter — and only one of them is the window a user sees.
 */
async function workbenchPage(browser: Browser): Promise<Page> {
  const deadline = Date.now() + 120_000;
  while (Date.now() < deadline) {
    for (const context of browser.contexts()) {
      for (const page of context.pages()) {
        if ((await page.locator('.monaco-workbench').count()) > 0) return page;
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 1_000));
  }
  throw new Error('No VS Code workbench window appeared');
}

/**
 * Runs a command through the palette, the way a user reaches it.
 *
 * Deliberately not `executeCommand` through the extension host: that proves the
 * handler runs and skips everything between the user and the handler, which is
 * where "command not found" lives.
 */
export async function runCommandFromPalette(window: Page, title: string): Promise<void> {
  await window.keyboard.press('Control+Shift+P');
  const input = window.locator('.quick-input-widget input');
  await input.waitFor({ state: 'visible', timeout: 30_000 });
  await input.fill(`>${title}`);
  await window.waitForTimeout(600);
  await window.keyboard.press('Enter');
}

/**
 * Whether the palette offers a command with this label.
 *
 * The list fills after the keystrokes, later on a busy machine, and a webview
 * that takes the keyboard late can close the palette. So the row is waited for
 * instead of read after a fixed pause, and the palette is opened up to 3 times.
 */
export async function paletteOffers(window: Page, title: string): Promise<boolean> {
  const input = window.locator('.quick-input-widget input');
  const row = window.locator('.quick-input-list .monaco-list-row').filter({ hasText: title });
  let offered = false;
  for (let attempt = 0; attempt < 3 && !offered; attempt += 1) {
    await window.keyboard.press('Escape');
    await window.keyboard.press('Control+Shift+P');
    await input.waitFor({ state: 'visible', timeout: 30_000 });
    await input.fill(`>${title}`);
    offered = await row
      .first()
      .waitFor({ state: 'visible', timeout: 10_000 })
      .then(
        () => true,
        () => false,
      );
  }
  await window.keyboard.press('Escape');
  return offered;
}

/**
 * The chat panel's document: the webview frame whose text contains `text`.
 *
 * The panel is a webview inside a webview, so the visible document is a child
 * frame. Waiting for the text, not the frame, is what avoids reading a page that
 * has not rendered yet.
 */
export async function chatFrame(window: Page, text = 'ClawAI', timeoutMs = 60_000): Promise<Frame> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    for (const frame of window.frames()) {
      if (!frame.url().includes('vscode-webview')) continue;
      for (const child of frame.childFrames()) {
        const body = await child
          .locator('body')
          .innerText()
          .catch(() => '');
        if (body.includes(text)) return child;
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 1_000));
  }
  throw new Error(`The chat webview never showed "${text}"`);
}

/**
 * Signs the launched editor in to a fake backend, the way a user does: Connect,
 * the browser step (played by `completeSignIn`), then the chat input is usable.
 * Launch with `fakeBackendSettings(backend)` and `stubBrowser: true` first.
 */
export async function signInToFakeBackend(
  session: VscodeSession,
  backend: FakeBackend,
): Promise<Frame> {
  await session.window.waitForTimeout(3_000);
  await runCommandFromPalette(session.window, 'ClawAI: Connect');
  session.note('palette: ClawAI: Connect sent');
  const connectFrame = await frameShowingFakeBackend(session, backend);
  await connectFrame
    .locator('button', { hasText: 'Connect to ClawAI' })
    .last()
    .click({ timeout: 15_000 });
  session.note('clicked Connect');
  const deadline = Date.now() + 30_000;
  while (backend.state.init === undefined && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  if (backend.state.init === undefined) {
    const seen = backend.requests.map((request) => `${request.method} ${request.path}`).join(', ');
    throw new Error(
      `The extension never called authorize/init. The fake backend saw: [${seen}]. Editor said: ${session.diagnostics()}\nExtension log: ${extensionLogTail()}`,
    );
  }
  await completeSignIn(backend);
  const chat = await chatFrame(session.window, 'What should we build?', 90_000).catch(
    async (error: unknown) => {
      const panel = await chatFrame(session.window, 'ClawAI', 5_000)
        .then((frame) => frame.locator('body').innerText())
        .catch(() => '(no panel)');
      const seen = backend.requests
        .map((request) => `${request.method} ${request.path}`)
        .join(', ');
      throw new Error(
        `${String(error)}\nPanel says: ${panel.slice(0, 1_500)}\nBackend saw: [${seen}]\nEditor said: ${session.diagnostics()}\nExtension log: ${extensionLogTail()}`,
        { cause: error },
      );
    },
  );
  await chat.locator('#prompt').waitFor({ state: 'visible', timeout: 60_000 });
  return chat;
}

interface ConnectForm {
  readonly backend: string;
  readonly address: string;
  readonly disabled: boolean;
  readonly label: string;
}

/** What the Connect form shows right now: which backend is picked, its address, and whether the button works. */
async function readConnectForm(frame: Frame): Promise<ConnectForm | undefined> {
  return frame
    .evaluate((): ConnectForm => {
      const picked = document.querySelector<HTMLInputElement>(
        'input[name="backendEnvironment"]:checked',
      );
      const button = document.querySelector<HTMLButtonElement>('#connectButton');
      return {
        backend: picked?.value ?? '(none)',
        address: document.querySelector<HTMLInputElement>('#backendUrlInput')?.value ?? '',
        disabled: button?.disabled ?? true,
        label: button?.textContent.trim() ?? '',
      };
    })
    .catch(() => undefined);
}

/**
 * The Connect form, once it shows the fake backend as the picked server and its button works.
 *
 * Never clicked before that: a form that still shows the Cloud default would sign in to the real
 * Cloud site and overwrite the saved server, and the fake backend would see nothing (2026-12-24: the
 * cause of "init never called" in this lane; the panel left Cloud selected after its start-up check).
 */
async function frameShowingFakeBackend(
  session: VscodeSession,
  backend: FakeBackend,
): Promise<Frame> {
  const deadline = Date.now() + 60_000;
  let last = '(no Connect form found)';
  while (Date.now() < deadline) {
    const frame = await chatFrame(session.window, 'Connect to ClawAI', 5_000).catch(
      () => undefined,
    );
    const form = frame === undefined ? undefined : await readConnectForm(frame);
    if (frame !== undefined && form !== undefined) {
      last = `backend=${form.backend} address=${form.address} disabled=${String(form.disabled)} label=${form.label}`;
      if (form.backend === 'CUSTOM' && form.address === backend.url && !form.disabled) {
        session.note(`Connect form ready: ${last}`);
        return frame;
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(
    `The Connect form never showed the fake backend ${backend.url}; it showed: ${last}. Editor said: ${session.diagnostics()}`,
  );
}

/** The extension host's own ClawAI log lines from the newest throwaway profile, for a failure message. */
export function extensionLogTail(): string {
  const roots = readdirSync(tmpdir())
    .filter((name) => name.startsWith('claw-e2e-user-'))
    .map((name) => path.join(tmpdir(), name))
    .sort((left, right) => statSync(right).mtimeMs - statSync(left).mtimeMs);
  const lines: string[] = [];
  const walk = (directory: string): void => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const full = path.join(directory, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.log') && /clawai|exthost/iu.test(full)) {
        const matching = readFileSync(full, 'utf8')
          .split('\n')
          .filter((line) => /claw|error|warn/iu.test(line));
        lines.push(...matching.slice(-25));
      }
    }
  };
  const newest = roots[0];
  if (newest !== undefined && existsSync(path.join(newest, 'logs')))
    walk(path.join(newest, 'logs'));
  return lines.slice(-40).join('\n');
}
