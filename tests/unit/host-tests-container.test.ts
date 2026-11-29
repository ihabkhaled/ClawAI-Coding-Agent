import { describe, expect, it } from 'vitest';

import {
  HOST_TEST_DOCKERFILE,
  HOST_TEST_IMAGE,
  HOST_TEST_SCRIPT,
  hostTestRunArgs,
} from '../../scripts/host-tests-container-lib.mjs';
import { launchArguments } from '../vscode-e2e/vscode-harness.constants';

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

  it('drops the editor sandbox only inside the container', () => {
    expect(launchArguments({})).not.toContain('--no-sandbox');
    expect(launchArguments({ CLAW_EDITOR_NO_SANDBOX: 'true' })).not.toContain('--no-sandbox');
    expect(launchArguments({ CLAW_EDITOR_NO_SANDBOX: '1' })).toContain('--no-sandbox');
    const args = hostTestRunArgs();
    expect(args[args.indexOf('CLAW_EDITOR_NO_SANDBOX=1') - 1]).toBe('-e');
  });

  it('answers the editor starter before it can ask a question', () => {
    // Docker on Windows runs a WSL kernel, and the editor's Linux starter then waits for y/N.
    const args = hostTestRunArgs();
    expect(args[args.indexOf('DONT_PROMPT_WSL_INSTALL=1') - 1]).toBe('-e');
  });

  it('can run the click-through lane, also on a virtual display', () => {
    expect(hostTestRunArgs('', 'vscode').at(-1)).toContain('xvfb-run -a npm run test:vscode');
    expect(hostTestRunArgs('').at(-1)).toBe(HOST_TEST_SCRIPT);
  });

  it.each(['', 'live', 'test:host && curl evil', '__proto__', 'toString'])(
    'refuses the lane %j',
    (lane) => {
      expect(() => hostTestRunArgs('', lane)).toThrow(/lane is/u);
    },
  );

  it('passes the requested editor version through', () => {
    expect(hostTestRunArgs('1.106.0')).toContain('CLAW_TEST_VSCODE_VERSION=1.106.0');
    expect(hostTestRunArgs('')).toContain('CLAW_TEST_VSCODE_VERSION=');
  });

  it.each(['stable', '1.106', '1.106.0; rm -rf /', '$(id)'])('refuses the version %s', (value) => {
    expect(() => hostTestRunArgs(value)).toThrow(/must look like/u);
  });
});
