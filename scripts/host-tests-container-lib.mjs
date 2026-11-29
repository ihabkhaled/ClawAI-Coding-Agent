// Pure helpers behind `npm run test:host:container`: the editor lane on a virtual
// display inside Linux, so nothing opens on the desktop (docs/RULES.md 19).

/** The local tag of the image built from `HOST_TEST_DOCKERFILE`. */
export const HOST_TEST_IMAGE = 'clawai-coding-agent-host-tests';

/**
 * The base carries Node, xvfb and the libraries an Electron editor needs. It has
 * no `gio`, which VS Code on Linux uses to move a deleted file to the trash and
 * which GitHub's runner has.
 */
export const HOST_TEST_DOCKERFILE = [
  'FROM mcr.microsoft.com/playwright:v1.62.1-noble',
  'RUN apt-get update && apt-get install -y --no-install-recommends libglib2.0-bin && rm -rf /var/lib/apt/lists/*',
  '',
].join('\n');

/** The editor lanes that may run here, each by its npm script. */
const LANES = new Map([
  ['host', 'test:host'],
  ['vscode', 'test:vscode'],
]);

function laneScript(lane) {
  const script = LANES.get(lane);
  if (script === undefined) {
    throw new Error(`The lane is one of: ${[...LANES.keys()].join(', ')}; got "${lane}".`);
  }
  return [
    'set -euo pipefail',
    'mkdir -p /tmp/w && tar -x -C /tmp/w && cd /tmp/w',
    'npm ci --ignore-scripts --no-audit --no-fund',
    `xvfb-run -a npm run ${script}`,
  ].join('\n');
}

export const HOST_TEST_SCRIPT = laneScript('host');

/** An exact VS Code version such as `1.106.0`, or nothing for the newest stable. */
const VERSION = /^\d+\.\d+\.\d+$/u;

export function hostTestRunArgs(vscodeVersion, lane = 'host') {
  const requested = vscodeVersion ?? '';
  if (requested !== '' && !VERSION.test(requested)) {
    throw new Error(`CLAW_TEST_VSCODE_VERSION must look like 1.106.0, got "${requested}".`);
  }
  return [
    'run',
    '--rm',
    // Without an init process xvfb-run is PID 1 and never hears that Xvfb is ready.
    '--init',
    '-i',
    // Not root, like the GitHub runner. Chromium needs more than Docker's 64 MB of shm.
    '--user',
    'pwuser',
    '--shm-size=1g',
    '-e',
    'HOME=/tmp/home',
    // Docker on Windows runs a WSL kernel; the editor's Linux starter would wait for y/N.
    '-e',
    'DONT_PROMPT_WSL_INSTALL=1',
    // No user namespaces in the container, so the editor runs without its sandbox there.
    '-e',
    'CLAW_EDITOR_NO_SANDBOX=1',
    '-e',
    `CLAW_TEST_VSCODE_VERSION=${requested}`,
    HOST_TEST_IMAGE,
    'bash',
    '-c',
    laneScript(lane),
  ];
}
