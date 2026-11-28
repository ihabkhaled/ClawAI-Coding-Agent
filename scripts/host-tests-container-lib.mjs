// Pure helpers behind `npm run test:host:container`: the editor lane on a virtual
// display inside Linux, so nothing opens on the desktop (docs/RULES.md 19).

/** Carries Node, xvfb and the libraries an Electron editor needs. */
export const HOST_TEST_IMAGE = 'mcr.microsoft.com/playwright:v1.62.1-noble';

export const HOST_TEST_SCRIPT = [
  'set -euo pipefail',
  'mkdir -p /tmp/w && tar -x -C /tmp/w && cd /tmp/w',
  'npm ci --ignore-scripts --no-audit --no-fund',
  'xvfb-run -a npm run test:host',
].join('\n');

/** An exact VS Code version such as `1.106.0`, or nothing for the newest stable. */
const VERSION = /^\d+\.\d+\.\d+$/u;

export function hostTestRunArgs(vscodeVersion) {
  const requested = vscodeVersion ?? '';
  if (requested !== '' && !VERSION.test(requested)) {
    throw new Error(`CLAW_TEST_VSCODE_VERSION must look like 1.106.0, got "${requested}".`);
  }
  return [
    'run',
    '--rm',
    '-i',
    // Not root, like the GitHub runner. Chromium needs more than Docker's 64 MB of shm.
    '--user',
    'pwuser',
    '--shm-size=1g',
    '-e',
    'HOME=/tmp/home',
    '-e',
    `CLAW_TEST_VSCODE_VERSION=${requested}`,
    HOST_TEST_IMAGE,
    'bash',
    '-c',
    HOST_TEST_SCRIPT,
  ];
}
