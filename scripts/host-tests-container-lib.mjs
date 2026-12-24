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

/** Spec files or folders to run instead of the whole lane: plain relative paths only. */
const SPEC_PATH = /^[\w./-]+$/u;

/** How many times a lane's specs run in one container: a whole number from 1 to 20. */
const MAX_REPEAT = 20;

function repeatFlag(repeat) {
  const count = Number(repeat ?? 1);
  if (!Number.isInteger(count) || count < 1 || count > MAX_REPEAT) {
    throw new Error(
      `CLAW_LANE_REPEAT must be a whole number from 1 to ${MAX_REPEAT}, got "${repeat}".`,
    );
  }
  return count === 1 ? [] : [`--repeat-each=${count}`];
}

function laneScript(lane, specs = [], repeat = 1) {
  const extraArguments = [...specs, ...repeatFlag(repeat)];
  for (const spec of specs) {
    if (!SPEC_PATH.test(spec))
      throw new Error(`A spec path uses letters, digits and _ . / - only, got "${spec}".`);
  }
  const script = LANES.get(lane);
  if (script === undefined) {
    throw new Error(`The lane is one of: ${[...LANES.keys()].join(', ')}; got "${lane}".`);
  }
  return [
    'set -euo pipefail',
    // -i reads past the zero blocks between the git archive and the untracked-files archive.
    'mkdir -p /tmp/w && tar -x -i -C /tmp/w && cd /tmp/w',
    'npm ci --ignore-scripts --no-audit --no-fund',
    `xvfb-run -a npm run ${script}${extraArguments.length === 0 ? '' : ` -- ${extraArguments.join(' ')}`}`,
  ].join('\n');
}

export const HOST_TEST_SCRIPT = laneScript('host');

/** An exact VS Code version such as `1.106.0`, or nothing for the newest stable. */
const VERSION = /^\d+\.\d+\.\d+$/u;

/** A Docker container name: safe to pass as one argument and to read in `docker ps`. */
const CONTAINER_NAME = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,62}$/u;

/** The paths from `git ls-files --others --exclude-standard -z`: NUL separated, maybe a trailing NUL. */
export function parseUntrackedList(output) {
  return String(output ?? '')
    .split('\0')
    .filter((path) => path !== '');
}

export function hostTestRunArgs(vscodeVersion, lane = 'host', name = '', specs = [], repeat = 1) {
  const requested = vscodeVersion ?? '';
  if (requested !== '' && !VERSION.test(requested)) {
    throw new Error(`CLAW_TEST_VSCODE_VERSION must look like 1.106.0, got "${requested}".`);
  }
  const requestedName = name ?? '';
  if (requestedName !== '' && !CONTAINER_NAME.test(requestedName)) {
    throw new Error(
      `CLAW_CONTAINER_NAME must start with a letter or digit and use only letters, digits, _ . - (63 at most), got "${requestedName}".`,
    );
  }
  return [
    'run',
    '--rm',
    ...(requestedName === '' ? [] : ['--name', requestedName]),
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
    laneScript(lane, specs, repeat),
  ];
}

/**
 * Sends the git archive and then the untracked-files archive into one sink (the container's tar).
 *
 * The second archive is a Buffer made beforehand, written only once the first has ended. Piping a
 * child's stdout into the sink after the fact lost it: the stream had already finished and the
 * container saw no untracked file (2026-12-24).
 */
export function sendArchives(first, extra, sink) {
  first.pipe(sink, { end: false });
  first.once('end', () => {
    sink.end(extra);
  });
}
