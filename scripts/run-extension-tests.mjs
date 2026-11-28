import { cpSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import process, { env } from 'node:process';
import { fileURLToPath, pathToFileURL, URL } from 'node:url';

import { runTests } from '@vscode/test-electron';

import { assertNoDesktopWindow } from './desktop-window-guard.mjs';
import { retryOnce } from './retry-once.mjs';

// First, so nothing is copied or downloaded for a run that may not open its window.
assertNoDesktopWindow('extension-host lane');

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const source = fileURLToPath(new URL('../tests/fixtures/workspace/', import.meta.url));
// A copy, not the committed fixture. The host suite drives real tools that
// write files and make commits, and running them against a tracked folder
// would dirty the repository on every run. A new copy per attempt: a retry on
// the first attempt's leftovers fails for its own reason and hides the real one.
function freshWorkspace() {
  const fixture = mkdtempSync(join(tmpdir(), 'claw-host-ws-'));
  cpSync(source, fixture, { recursive: true });
  return fixture;
}

delete env.ELECTRON_RUN_AS_NODE;

// The newest stable VS Code unless CLAW_TEST_VSCODE_VERSION names one, so the lane can
// also be run on the engine floor: `CLAW_TEST_VSCODE_VERSION=1.106.0 npm run test:host`.
const vscodeVersion = env.CLAW_TEST_VSCODE_VERSION || undefined;

await retryOnce(
  () =>
    runTests({
      version: vscodeVersion,
      extensionDevelopmentPath: root,
      extensionTestsPath: join(root, 'tests', 'extension-host', 'index.cjs'),
      launchArgs: [
        '--disable-extensions',
        '--disable-workspace-trust',
        `--folder-uri=${pathToFileURL(freshWorkspace()).toString()}`,
      ],
    }),
  {
    label: 'extension-host lane',
    log: (line) =>
      process.stderr.write(`${line}
`),
  },
);
