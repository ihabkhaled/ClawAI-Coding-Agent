import { describe, expect, it } from 'vitest';

import {
  HOST_TEST_DOCKERFILE,
  HOST_TEST_IMAGE,
  HOST_TEST_SCRIPT,
  hostTestRunArgs,
} from '../../scripts/host-tests-container-lib.mjs';

describe('editor lane in a container', () => {
  it('runs the editor on a virtual display, never on the desktop', () => {
    expect(HOST_TEST_SCRIPT).toContain('xvfb-run -a npm run test:host');
  });

  it('builds on a pinned base and adds the trash tool the editor calls', () => {
    expect(HOST_TEST_DOCKERFILE).toMatch(
      /^FROM mcr\.microsoft\.com\/playwright:v\d+\.\d+\.\d+-noble\n/u,
    );
    expect(HOST_TEST_DOCKERFILE).toContain('libglib2.0-bin');
  });

  it('runs as an unprivileged user in the pinned image', () => {
    const args = hostTestRunArgs();
    expect(args).toContain(HOST_TEST_IMAGE);
    expect(args).toContain('--init');
    expect(args[args.indexOf('--user') + 1]).toBe('pwuser');
    expect(args).not.toContain('--privileged');
    expect(args).not.toContain('-v');
  });

  it('passes the requested editor version through', () => {
    expect(hostTestRunArgs('1.106.0')).toContain('CLAW_TEST_VSCODE_VERSION=1.106.0');
    expect(hostTestRunArgs('')).toContain('CLAW_TEST_VSCODE_VERSION=');
  });

  it.each(['stable', '1.106', '1.106.0; rm -rf /', '$(id)'])('refuses the version %s', (value) => {
    expect(() => hostTestRunArgs(value)).toThrow(/must look like/u);
  });
});
