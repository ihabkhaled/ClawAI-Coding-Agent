import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { env } from 'node:process';

import { downloadAndUnzipVSCode } from '@vscode/test-electron';
import { chromium } from 'playwright';

import { assertNoDesktopWindow } from '../../scripts/desktop-window-guard.mjs';

import { launchArguments } from './vscode-harness.constants';

import type { ChildProcess } from 'node:child_process';
import type { Browser, Page } from 'playwright';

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
function editorEnvironment(): NodeJS.ProcessEnv {
  const inherited = { ...env };
  delete inherited.ELECTRON_RUN_AS_NODE;
  return inherited;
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
    { stdio: ['ignore', 'pipe', 'pipe'], detached: false, env: editorEnvironment() },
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

  return {
    browser,
    process: child,
    window,
    workspace: options.workspace,
    diagnostics: () => diagnostics.join('').slice(-4_000),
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
